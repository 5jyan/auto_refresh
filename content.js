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
    } else if (message.action === 'checkStatus') {
        // 현재 새로고침 활성화 상태 확인
        const isActive = refreshInterval !== null || textCheckInterval !== null;
        sendResponse({ active: isActive });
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

// localStorage 변화 감지로 외부에서 중지 명령 감지
window.addEventListener('storage', function(e) {
    if (e.key === 'autoRefreshActive' && e.newValue === null) {
        // localStorage에서 설정이 삭제되면 즉시 중지
        stopAutoRefresh();
    }
});

// 주기적으로 localStorage 확인 (storage 이벤트가 안될 경우 대비)
setInterval(() => {
    const isActive = localStorage.getItem('autoRefreshActive');
    if (!isActive && (refreshInterval || textCheckInterval)) {
        console.log('localStorage 설정이 없어서 새로고침을 중지합니다');
        stopAutoRefresh();
    }
}, 1000);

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

    // 강력한 알람 소리 재생
    try {
        const audioContext = new (window.AudioContext || window.webkitAudioContext)();

        // 알람 패턴: 높은 주파수로 반복되는 강한 알람
        const playAlarmBeep = (frequency, startTime, duration = 0.15) => {
            const oscillator = audioContext.createOscillator();
            const gainNode = audioContext.createGain();

            oscillator.connect(gainNode);
            gainNode.connect(audioContext.destination);

            oscillator.frequency.setValueAtTime(frequency, startTime);
            oscillator.type = 'square'; // 더 날카로운 소리

            gainNode.gain.setValueAtTime(0, startTime);
            gainNode.gain.linearRampToValueAtTime(0.5, startTime + 0.01);
            gainNode.gain.exponentialRampToValueAtTime(0.01, startTime + duration);

            oscillator.start(startTime);
            oscillator.stop(startTime + duration);
        };

        // 긴급 알람 패턴 (높은 주파수로 빠르게 반복)
        const currentTime = audioContext.currentTime;

        // 첫 번째 시리즈: 높은음 3연타
        playAlarmBeep(1200, currentTime, 0.2);
        playAlarmBeep(1200, currentTime + 0.25, 0.2);
        playAlarmBeep(1200, currentTime + 0.5, 0.2);

        // 잠시 쉬고
        // 두 번째 시리즈: 더 높은음 3연타
        playAlarmBeep(1500, currentTime + 1.0, 0.2);
        playAlarmBeep(1500, currentTime + 1.25, 0.2);
        playAlarmBeep(1500, currentTime + 1.5, 0.2);

        // 세 번째 시리즈: 가장 높은음 연속 알람
        playAlarmBeep(1800, currentTime + 2.0, 0.15);
        playAlarmBeep(1800, currentTime + 2.2, 0.15);
        playAlarmBeep(1800, currentTime + 2.4, 0.15);
        playAlarmBeep(1800, currentTime + 2.6, 0.15);

    } catch (e) {
        // Web Audio API 실패 시 대체 방법
        try {
            // 긴급성을 나타내는 간단한 반복 beep
            for (let i = 0; i < 6; i++) {
                setTimeout(() => {
                    const audio = new Audio('data:audio/wav;base64,UklGRu4AAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YcoAAACBhYqFbF1fdJivrJBhNjVgodDbq2EcBj+a2/LDciUFLIHO8tiJNwgZaLvt559NEAxQp+PwtmMcBjiR1/LMeSwFJHfH8N2QQAoUXrTp66hVFApGn+DyvmMZBSOq4/Kgfh8DH3m68e6hdRULLnfI6e2qlhELM4TH7+3kuXcWC2Kg4O2Nvi8FhQP/');
                    audio.volume = 1.0;
                    audio.playbackRate = 1.5; // 더 빠른 재생으로 긴급함 표현
                    audio.play().catch(() => {});
                }, i * 300);
            }
        } catch (fallbackError) {
            // 모든 방법 실패 시 무시
        }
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