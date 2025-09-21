document.addEventListener('DOMContentLoaded', async function() {
    const startBtn = document.getElementById('startBtn');
    const stopBtn = document.getElementById('stopBtn');
    const intervalInput = document.getElementById('interval');
    const stopTextsInput = document.getElementById('stopTexts');
    const statusDiv = document.getElementById('status');
    const countdownDiv = document.getElementById('countdown');

    // 현재 탭 ID 가져오기
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const tabId = tab.id;

    // 저장된 설정 불러오기 및 현재 상태 확인
    const result = await chrome.storage.local.get([`refresh_${tabId}`]);
    const refreshData = result[`refresh_${tabId}`];

    // content script에 현재 상태 확인 요청
    let isCurrentlyActive = false;
    try {
        const response = await chrome.tabs.sendMessage(tabId, { action: 'checkStatus' });
        isCurrentlyActive = response && response.active;
    } catch (error) {
        // content script가 응답하지 않으면 storage 데이터로 판단
        isCurrentlyActive = refreshData && refreshData.active;
    }

    if (isCurrentlyActive && refreshData) {
        updateUI(true, refreshData.interval);
        startCountdown(refreshData.interval);
    } else {
        updateUI(false, parseInt(intervalInput.value));
        // 불일치하는 경우 storage 정리
        if (refreshData && refreshData.active && !isCurrentlyActive) {
            await chrome.storage.local.remove([`refresh_${tabId}`]);
        }
    }

    // storage 변화 감지 (텍스트 감지로 자동 중지될 때)
    chrome.storage.onChanged.addListener((changes, namespace) => {
        if (namespace === 'local') {
            const refreshKey = `refresh_${tabId}`;
            if (changes[refreshKey]) {
                if (changes[refreshKey].newValue === undefined) {
                    // 설정이 삭제됨 = 자동 중지됨
                    updateUI(false, parseInt(intervalInput.value));
                    stopCountdown();
                }
            }
        }
    });

    // 시작 버튼 클릭
    startBtn.addEventListener('click', async function() {
        const interval = parseInt(intervalInput.value);

        if (interval < 1 || interval > 3600) {
            alert('새로고침 간격은 1초에서 1시간(3600초) 사이여야 합니다.');
            return;
        }

        // 중지 텍스트 파싱
        const stopTextsValue = stopTextsInput.value.trim();
        const stopTexts = stopTextsValue
            ? stopTextsValue.split(',').map(text => text.trim()).filter(text => text.length > 0)
            : ['일반실', '특실', '입석', '좌석'];

        try {
            // content script가 로드되었는지 확인
            const response = await chrome.tabs.sendMessage(tabId, {
                action: 'startRefresh',
                interval: interval,
                stopTexts: stopTexts
            });

            if (response && response.success) {
                // 설정 저장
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
            } else {
                throw new Error('Content script 응답 없음');
            }
        } catch (error) {
            console.error('새로고침 시작 중 오류:', error);

            // Content script를 직접 주입
            try {
                await chrome.scripting.executeScript({
                    target: { tabId: tabId },
                    files: ['content.js']
                });

                // 잠시 후 다시 시도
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
                        console.error('재시도 중 오류:', retryError);
                        alert('새로고침을 시작할 수 없습니다. 페이지를 새로고침하고 다시 시도해주세요.');
                    }
                }, 500);
            } catch (injectError) {
                console.error('스크립트 주입 오류:', injectError);
                alert('이 페이지에서는 자동 새로고침을 사용할 수 없습니다. (chrome://, file:// 등)');
            }
        }
    });

    // 중지 버튼 클릭
    stopBtn.addEventListener('click', async function() {
        try {
            // 설정 먼저 삭제
            await chrome.storage.local.remove([`refresh_${tabId}`]);

            // content script에 중지 명령 및 localStorage 삭제
            try {
                await chrome.tabs.sendMessage(tabId, {
                    action: 'stopRefresh'
                });
            } catch (messageError) {
                // content script가 응답하지 않으면 직접 스크립트 실행으로 localStorage 삭제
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
                    console.log('localStorage 직접 삭제도 실패');
                }
            }

            updateUI(false, parseInt(intervalInput.value));
            stopCountdown();
        } catch (error) {
            console.error('새로고침 중지 중 오류:', error);
            // 강제로 설정 삭제 시도
            try {
                await chrome.storage.local.remove([`refresh_${tabId}`]);
            } catch (e) {}

            updateUI(false, parseInt(intervalInput.value));
            stopCountdown();
        }
    });

    function updateUI(isActive, interval) {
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

    let countdownInterval = null;

    function startCountdown(interval) {
        // 기존 카운트다운이 있다면 정리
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