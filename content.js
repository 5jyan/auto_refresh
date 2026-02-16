let refreshInterval = null;
let textCheckInterval = null;
let textObserver = null;
let textObserverTimer = null;
let refreshTimeoutId = null;

// ?앹뾽?먯꽌 硫붿떆吏 ?섏떊
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.action === 'startRefresh') {
        startAutoRefresh(message.interval, message.stopTexts);
        sendResponse({ success: true });
    } else if (message.action === 'stopRefresh') {
        stopAutoRefresh();
        sendResponse({ success: true });
    } else if (message.action === 'checkStatus') {
        // ?꾩옱 ?덈줈怨좎묠 ?쒖꽦???곹깭 ?뺤씤
        const isActive = refreshInterval !== null || textCheckInterval !== null;
        sendResponse({ active: isActive });
    }
});

function startAutoRefresh(intervalSeconds, stopTexts = ['일반실', '특실', '입석', '좌석']) {
    // ?? ?? ????? ??? ??
    if (refreshInterval) {
        clearInterval(refreshInterval);
    }
    if (textCheckInterval) {
        clearInterval(textCheckInterval);
    }
    stopTextObserver();

    console.log(`?? ???? ??: ${intervalSeconds}? ??`);
    console.log(`??? ?? ??: ${stopTexts.join(', ')}`);

    // localStorage? ?? ???? ?? ??
    localStorage.setItem('autoRefreshActive', 'true');
    localStorage.setItem('autoRefreshInterval', intervalSeconds.toString());
    localStorage.setItem('autoRefreshStartTime', Date.now().toString());
    localStorage.setItem('autoRefreshStopTexts', JSON.stringify(stopTexts));

    // ?? ?? ?? ??
    if (handleStopTextsFound(stopTexts)) {
        return;
    }

    startTextObserver(stopTexts);

    // ??? ?? ?? (2???)
    textCheckInterval = setInterval(() => {
        handleStopTextsFound(stopTexts);
    }, 2000);

    // ???? ?? ??
    refreshInterval = setInterval(() => {
        console.log('??? ???? ?...');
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
    stopTextObserver();
    if (refreshTimeoutId) {
        clearTimeout(refreshTimeoutId);
        refreshTimeoutId = null;
    }
    console.log('?? ???? ???');

    // localStorage?? ?? ??
    localStorage.removeItem('autoRefreshActive');
    localStorage.removeItem('autoRefreshInterval');
    localStorage.removeItem('autoRefreshStartTime');
    localStorage.removeItem('autoRefreshStopTexts');
}

window.addEventListener('storage', function(e) {
    if (e.key === 'autoRefreshActive' && e.newValue === null) {
        // localStorage?먯꽌 ?ㅼ젙????젣?섎㈃ 利됱떆 以묒?
        stopAutoRefresh();
    }
});

// 二쇨린?곸쑝濡?localStorage ?뺤씤 (storage ?대깽?멸? ?덈맆 寃쎌슦 ?鍮?
setInterval(() => {
    const isActive = localStorage.getItem('autoRefreshActive');
    if (!isActive && (refreshInterval || textCheckInterval)) {
        console.log('localStorage 설정이 없어 자동 새로고침을 중지합니다.');
        stopAutoRefresh();
    }
}, 1000);

// ?띿뒪??媛먯? ?⑥닔
function checkForStopTexts(stopTexts) {
    const pageText = document.body.innerText || document.body.textContent || '';

    for (const text of stopTexts) {
        if (pageText.includes(text)) {
            console.log(`??? ??: "${text}"`);
            return true;
        }
    }
    return false;
}

function handleStopTextsFound(stopTexts) {
    if (checkForStopTexts(stopTexts)) {
        console.log('?? ??? ??! ?? ????? ?????.');
        showNotification('?? ???? ???? ?? ????? ???????!');
        stopAutoRefresh();

        // background script? ?? ?? ??
        chrome.runtime.sendMessage({ action: 'refreshStopped' });
        return true;
    }
    return false;
}

function startTextObserver(stopTexts) {
    stopTextObserver();

    const startObserver = () => {
        if (!document.body) {
            return;
        }

        textObserver = new MutationObserver(() => {
            if (textObserverTimer) {
                return;
            }
            textObserverTimer = setTimeout(() => {
                textObserverTimer = null;
                handleStopTextsFound(stopTexts);
            }, 50);
        });

        textObserver.observe(document.body, {
            childList: true,
            subtree: true,
            characterData: true
        });
    };

    if (document.body) {
        startObserver();
    } else {
        document.addEventListener('DOMContentLoaded', startObserver, { once: true });
    }
}

function stopTextObserver() {
    if (textObserver) {
        textObserver.disconnect();
        textObserver = null;
    }
    if (textObserverTimer) {
        clearTimeout(textObserverTimer);
        textObserverTimer = null;
    }
}

function showNotification(message) {
    // ????? ???????? ??? ??? ???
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

    // 5??????? ???
    setTimeout(() => {
        if (notification.parentNode) {
            notification.parentNode.removeChild(notification);
        }
    }, 5000);

    // ??? ?????offscreen???? (MVC3)
    try {
        chrome.runtime.sendMessage({ action: 'playAlarm' }, () => {
            if (chrome.runtime.lastError) {
                playLocalAlarm();
            }
        });
    } catch (e) {
        playLocalAlarm();
    }
}

function playLocalAlarm() {
    // ???????? ??? ??? (autoplay ???????? ??????)
    try {
        const audioContext = new (window.AudioContext || window.webkitAudioContext)();

        // ??? ???: ??? ?????? ?????? ??? ???
        const playAlarmBeep = (frequency, startTime, duration = 0.15) => {
            const oscillator = audioContext.createOscillator();
            const gainNode = audioContext.createGain();

            oscillator.connect(gainNode);
            gainNode.connect(audioContext.destination);

            oscillator.frequency.setValueAtTime(frequency, startTime);
            oscillator.type = 'square'; // ???????? ???

            gainNode.gain.setValueAtTime(0, startTime);
            gainNode.gain.linearRampToValueAtTime(0.5, startTime + 0.01);
            gainNode.gain.exponentialRampToValueAtTime(0.01, startTime + duration);

            oscillator.start(startTime);
            oscillator.stop(startTime + duration);
        };

        // ??? ??? ??? (??? ?????? ????????)
        const currentTime = audioContext.currentTime;

        // ????? ????? ?????3???
        playAlarmBeep(1200, currentTime, 0.2);
        playAlarmBeep(1200, currentTime + 0.25, 0.2);
        playAlarmBeep(1200, currentTime + 0.5, 0.2);

        // ??? ???
        // ????? ????? ???????3???
        playAlarmBeep(1500, currentTime + 1.0, 0.2);
        playAlarmBeep(1500, currentTime + 1.25, 0.2);
        playAlarmBeep(1500, currentTime + 1.5, 0.2);

        // ????? ????? ???????????? ???
        playAlarmBeep(1800, currentTime + 2.0, 0.15);
        playAlarmBeep(1800, currentTime + 2.2, 0.15);
        playAlarmBeep(1800, currentTime + 2.4, 0.15);
        playAlarmBeep(1800, currentTime + 2.6, 0.15);

    } catch (e) {
        // Web Audio API ??? ?????????
        try {
            // ?????? ?????? ???????? beep
            for (let i = 0; i < 6; i++) {
                setTimeout(() => {
                    const audio = new Audio('data:audio/wav;base64,UklGRu4AAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YcoAAACBhYqFbF1fdJivrJBhNjVgodDbq2EcBj+a2/LDciUFLIHO8tiJNwgZaLvt559NEAxQp+PwtmMcBjiR1/LMeSwFJHfH8N2QQAoUXrTp66hVFApGn+DyvmMZBSOq4/Kgfh8DH3m68e6hdRULLnfI6e2qlhELM4TH7+3kuXcWC2Kg4O2Nvi8FhQP/');
                    audio.volume = 1.0;
                    audio.playbackRate = 1.5; // ????? ?????? ????????
                    audio.play().catch(() => {});
                }, i * 300);
            }
        } catch (fallbackError) {
            // ??? ??? ??? ?????
        }
    }
}

window.addEventListener('beforeunload', () => {
    if (refreshInterval) {
        clearInterval(refreshInterval);
        refreshInterval = null;
    }
    if (textCheckInterval) {
        clearInterval(textCheckInterval);
        textCheckInterval = null;
    }
    stopTextObserver();
    if (refreshTimeoutId) {
        clearTimeout(refreshTimeoutId);
        refreshTimeoutId = null;
    }
});



// ?섏씠吏 濡쒕뱶 ????λ맂 ?ㅼ젙 ?뺤씤 諛?蹂듭썝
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

        console.log(`?? ???? ??: ${intervalNum}? ??, ${remaining}? ? ????`);
        console.log(`??? ?? ??: ${stopTextsArray.join(', ')}`);

        // ?? ???? ?? ??? ??
        if (handleStopTextsFound(stopTextsArray)) {
            localStorage.removeItem('autoRefreshActive');
            return;
        }

        startTextObserver(stopTextsArray);

        // ??? ?? ?? ?? (2???)
        textCheckInterval = setInterval(() => {
            handleStopTextsFound(stopTextsArray);
        }, 2000);

        // ?? ?? ?? ? ????, ? ??? ?? ???? ??
        refreshTimeoutId = setTimeout(() => {
            if (localStorage.getItem('autoRefreshActive') !== 'true') {
                refreshTimeoutId = null;
                return;
            }
            console.log('페이지 새로고침 중...');
            location.reload();
        }, remaining * 1000);

        // ?? ???? ???? ??
        refreshInterval = setInterval(() => {
            console.log('??? ???? ?...');
            location.reload();
        }, intervalNum * 1000);
    }
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', checkAndRestoreRefresh);
} else {
    checkAndRestoreRefresh();
}


