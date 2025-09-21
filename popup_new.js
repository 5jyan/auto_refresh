document.addEventListener('DOMContentLoaded', function() {
    const startBtn = document.getElementById('startBtn');
    const stopBtn = document.getElementById('stopBtn');
    const intervalInput = document.getElementById('interval');
    const stopTextsInput = document.getElementById('stopTexts');
    const statusDiv = document.getElementById('status');
    const countdownDiv = document.getElementById('countdown');

    let tabId = null;
    let countdownInterval = null;

    console.log('팝업 로드됨');

    // 초기화
    init();

    async function init() {
        try {
            const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
            tabId = tab.id;
            console.log('탭 ID:', tabId);

            await checkStatus();
            setupEventListeners();
        } catch (error) {
            console.error('초기화 실패:', error);
        }
    }

    async function checkStatus() {
        try {
            const result = await chrome.storage.local.get([`refresh_${tabId}`]);
            const refreshData = result[`refresh_${tabId}`];

            console.log('현재 저장된 데이터:', refreshData);

            if (refreshData && refreshData.active) {
                updateUI(true, refreshData.interval);
                startCountdown(refreshData.interval);
            } else {
                updateUI(false, parseInt(intervalInput.value));
            }
        } catch (error) {
            console.error('상태 확인 실패:', error);
            updateUI(false, parseInt(intervalInput.value));
        }
    }

    function setupEventListeners() {
        console.log('이벤트 리스너 설정 중...');

        // 시작 버튼
        startBtn.addEventListener('click', async function() {
            console.log('시작 버튼 클릭됨');

            const interval = parseInt(intervalInput.value);
            if (interval < 1 || interval > 3600) {
                alert('새로고침 간격은 1초에서 1시간 사이여야 합니다.');
                return;
            }

            const stopTextsValue = stopTextsInput.value.trim();
            const stopTexts = stopTextsValue
                ? stopTextsValue.split(',').map(text => text.trim()).filter(text => text.length > 0)
                : ['일반실', '특실', '입석', '좌석'];

            try {
                const response = await chrome.tabs.sendMessage(tabId, {
                    action: 'startRefresh',
                    interval: interval,
                    stopTexts: stopTexts
                });

                if (response && response.success) {
                    await chrome.storage.local.set({
                        [`refresh_${tabId}`]: {
                            active: true,
                            interval: interval,
                            startTime: Date.now(),
                            stopTexts: stopTexts
                        }
                    });

                    updateUI(true, interval);
                    startCountdown(interval);
                    console.log('새로고침 시작됨');
                } else {
                    throw new Error('Content script 응답 없음');
                }
            } catch (error) {
                console.error('시작 실패:', error);

                try {
                    await chrome.scripting.executeScript({
                        target: { tabId: tabId },
                        files: ['content.js']
                    });

                    setTimeout(async () => {
                        try {
                            await chrome.tabs.sendMessage(tabId, {
                                action: 'startRefresh',
                                interval: interval,
                                stopTexts: stopTexts
                            });

                            await chrome.storage.local.set({
                                [`refresh_${tabId}`]: {
                                    active: true,
                                    interval: interval,
                                    startTime: Date.now(),
                                    stopTexts: stopTexts
                                }
                            });

                            updateUI(true, interval);
                            startCountdown(interval);
                        } catch (retryError) {
                            alert('새로고침을 시작할 수 없습니다.');
                        }
                    }, 500);
                } catch (injectError) {
                    alert('이 페이지에서는 사용할 수 없습니다.');
                }
            }
        });

        // 중지 버튼
        stopBtn.addEventListener('click', async function() {
            console.log('중지 버튼 클릭됨');

            try {
                await chrome.storage.local.remove([`refresh_${tabId}`]);

                try {
                    await chrome.tabs.sendMessage(tabId, { action: 'stopRefresh' });
                } catch (messageError) {
                    console.log('메시지 전송 실패, localStorage 직접 삭제');
                    try {
                        await chrome.scripting.executeScript({
                            target: { tabId: tabId },
                            func: () => {
                                localStorage.removeItem('autoRefreshActive');
                                localStorage.removeItem('autoRefreshInterval');
                                localStorage.removeItem('autoRefreshStartTime');
                                localStorage.removeItem('autoRefreshStopTexts');
                            }
                        });
                    } catch (scriptError) {
                        console.log('localStorage 삭제도 실패');
                    }
                }

                updateUI(false, parseInt(intervalInput.value));
                stopCountdown();
                console.log('새로고침 중지됨');
            } catch (error) {
                console.error('중지 실패:', error);
            }
        });

        // Storage 변화 감지
        chrome.storage.onChanged.addListener((changes, namespace) => {
            if (namespace === 'local' && tabId) {
                const refreshKey = `refresh_${tabId}`;
                if (changes[refreshKey] && changes[refreshKey].newValue === undefined) {
                    updateUI(false, parseInt(intervalInput.value));
                    stopCountdown();
                }
            }
        });

        console.log('이벤트 리스너 설정 완료');
    }

    function updateUI(isActive, interval) {
        console.log(`UI 업데이트: isActive=${isActive}, interval=${interval}`);

        if (isActive) {
            statusDiv.textContent = `${interval}초마다 자동 새로고침 중 (텍스트 감지 활성화)`;
            statusDiv.className = 'status active';
            startBtn.disabled = true;
            stopBtn.disabled = false;
            intervalInput.disabled = true;
            stopTextsInput.disabled = true;
        } else {
            statusDiv.textContent = '현재 페이지의 자동 새로고침이 비활성화되어 있습니다';
            statusDiv.className = 'status inactive';
            startBtn.disabled = false;
            stopBtn.disabled = true;
            intervalInput.disabled = false;
            stopTextsInput.disabled = false;
        }
    }

    function startCountdown(interval) {
        if (countdownInterval) {
            clearInterval(countdownInterval);
        }

        let remaining = interval;
        countdownInterval = setInterval(() => {
            remaining--;
            countdownDiv.textContent = `다음 새로고침까지: ${remaining}초`;

            if (remaining <= 0) {
                remaining = interval;
            }
        }, 1000);
    }

    function stopCountdown() {
        if (countdownInterval) {
            clearInterval(countdownInterval);
            countdownInterval = null;
        }
        countdownDiv.textContent = '';
    }
});