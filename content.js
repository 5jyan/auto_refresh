let refreshInterval = null;
let textCheckInterval = null;

// 팝업에서 메시지 수신
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.action === 'startRefresh') {
        startAutoRefresh(message.interval, message.stopTexts);
        sendResponse({ success: true });
    } else if (message.action === 'stopRefresh') {
        stopAutoRefresh();
        sendResponse({ success: true });
    }
});

function startAutoRefresh(intervalSeconds, stopTexts = ['일반실', '특실', '입석', '좌석']) {
    // 기존 새로고침이 있다면 중지
    if (refreshInterval) {
        clearInterval(refreshInterval);
    }
    if (textCheckInterval) {
        clearInterval(textCheckInterval);
    }

    console.log(`자동 새로고침 시작: ${intervalSeconds}초 간격`);
    console.log(`텍스트 감지 설정: ${stopTexts.join(', ')}`);

    // localStorage에 새로고침 설정 저장
    localStorage.setItem('autoRefreshActive', 'true');
    localStorage.setItem('autoRefreshInterval', intervalSeconds.toString());
    localStorage.setItem('autoRefreshStartTime', Date.now().toString());
    localStorage.setItem('autoRefreshStopTexts', JSON.stringify(stopTexts));

    // 텍스트 감지 체크 (2초마다)
    textCheckInterval = setInterval(() => {
        if (checkForStopTexts(stopTexts)) {
            console.log('목표 텍스트 발견! 자동 새로고침을 중지합니다.');
            showNotification('목표 텍스트가 발견되어 자동 새로고침이 중지되었습니다!');
            stopAutoRefresh();

            // background script에 자동 중지 알림
            chrome.runtime.sendMessage({ action: 'refreshStopped' });
            return;
        }
    }, 2000);

    // 새로운 새로고침 간격 설정
    refreshInterval = setInterval(() => {
        console.log('페이지 새로고침 중...');
        location.reload();
    }, intervalSeconds * 1000);
}

function stopAutoRefresh() {
    if (refreshInterval) {
        clearInterval(refreshInterval);
        refreshInterval = null;
    }
    if (textCheckInterval) {
        clearInterval(textCheckInterval);
        textCheckInterval = null;
    }
    console.log('자동 새로고침 중지됨');

    // localStorage에서 설정 제거
    localStorage.removeItem('autoRefreshActive');
    localStorage.removeItem('autoRefreshInterval');
    localStorage.removeItem('autoRefreshStartTime');
    localStorage.removeItem('autoRefreshStopTexts');
}

// 텍스트 감지 함수
function checkForStopTexts(stopTexts) {
    const pageText = document.body.innerText || document.body.textContent || '';

    for (const text of stopTexts) {
        if (pageText.includes(text)) {
            console.log(`텍스트 발견: "${text}"`);
            return true;
        }
    }
    return false;
}

// 알림 표시 함수
function showNotification(message) {
    // 페이지 상단에 눈에 띄는 알림 표시
    const notification = document.createElement('div');
    notification.style.cssText = `
        position: fixed;
        top: 0;
        left: 0;
        right: 0;
        background: #4CAF50;
        color: white;
        padding: 15px;
        text-align: center;
        font-size: 16px;
        font-weight: bold;
        z-index: 10000;
        box-shadow: 0 2px 10px rgba(0,0,0,0.3);
    `;
    notification.textContent = message;

    document.body.appendChild(notification);

    // 5초 후 알림 제거
    setTimeout(() => {
        if (notification.parentNode) {
            notification.parentNode.removeChild(notification);
        }
    }, 5000);

    // 소리로도 알림 (선택적)
    try {
        const audio = new Audio('data:audio/wav;base64,UklGRnoGAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQoGAACBhYqFbF1fdJivrJBhNjVgodDbq2EcBj+a2/LDciUFLIHO8tiJNwgZaLvt559NEAxQp+PwtmMcBjiR1/LMeSwFJHfH8N2QQAoUXrTp66hVFApGn+DyvmMZBSOq4/Kgfh8DH3m68e6hdRULLnfI6e2qlhELM4TH7+3kuXcWC2Kg4O2Nvi8FhQP/5B8AUB8AAAEACABkYXRhCgYAAIGFioVsXV90mK+skGE2NWCh0NurYRwGP5rb8sNyJQUsgc7y2Ik3CBlou+3nn00QDFC...==');
        audio.play().catch(() => {}); // 에러 무시
    } catch (e) {
        // 소리 재생 실패 시 무시
    }
}

// 페이지가 언로드될 때 새로고침 정리
window.addEventListener('beforeunload', () => {
    if (refreshInterval) {
        clearInterval(refreshInterval);
        refreshInterval = null;
    }
    if (textCheckInterval) {
        clearInterval(textCheckInterval);
        textCheckInterval = null;
    }
});

// 페이지 로드 시 저장된 설정 확인 및 복원
function checkAndRestoreRefresh() {
    const isActive = localStorage.getItem('autoRefreshActive');
    const interval = localStorage.getItem('autoRefreshInterval');
    const startTime = localStorage.getItem('autoRefreshStartTime');
    const stopTexts = localStorage.getItem('autoRefreshStopTexts');

    if (isActive === 'true' && interval && startTime) {
        const intervalNum = parseInt(interval);
        const startTimeNum = parseInt(startTime);
        const stopTextsArray = stopTexts ? JSON.parse(stopTexts) : ['일반실', '특실', '입석', '좌석'];
        const elapsed = Math.floor((Date.now() - startTimeNum) / 1000);
        const remaining = intervalNum - (elapsed % intervalNum);

        console.log(`자동 새로고침 복원: ${intervalNum}초 간격, ${remaining}초 후 새로고침`);
        console.log(`텍스트 감지 설정: ${stopTextsArray.join(', ')}`);

        // 먼저 텍스트가 이미 있는지 확인
        if (checkForStopTexts(stopTextsArray)) {
            console.log('목표 텍스트가 이미 페이지에 있어서 새로고침을 시작하지 않습니다.');
            showNotification('목표 텍스트가 이미 발견되어 자동 새로고침을 시작하지 않습니다.');
            localStorage.removeItem('autoRefreshActive');
            return;
        }

        // 텍스트 감지 체크 시작 (2초마다)
        textCheckInterval = setInterval(() => {
            if (checkForStopTexts(stopTextsArray)) {
                console.log('목표 텍스트 발견! 자동 새로고침을 중지합니다.');
                showNotification('목표 텍스트가 발견되어 자동 새로고침이 중지되었습니다!');
                stopAutoRefresh();

                // background script에 자동 중지 알림
                chrome.runtime.sendMessage({ action: 'refreshStopped' });
                return;
            }
        }, 2000);

        // 남은 시간 후에 첫 새로고침, 그 후 정상 간격으로 계속
        setTimeout(() => {
            console.log('페이지 새로고침 중...');
            location.reload();
        }, remaining * 1000);

        // 정상 간격으로 새로고침 설정
        refreshInterval = setInterval(() => {
            console.log('페이지 새로고침 중...');
            location.reload();
        }, intervalNum * 1000);
    }
}

// DOM이 로드되면 즉시 실행
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', checkAndRestoreRefresh);
} else {
    checkAndRestoreRefresh();
}