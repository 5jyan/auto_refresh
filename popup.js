document.addEventListener('DOMContentLoaded', function() {
    const startBtn = document.getElementById('startBtn');
    const stopBtn = document.getElementById('stopBtn');
    const intervalInput = document.getElementById('interval');
    const stopTextsInput = document.getElementById('stopTexts');
    const statusDiv = document.getElementById('status');
    const countdownDiv = document.getElementById('countdown');

    console.log('DOM 로드됨, 버튼 요소들 확인:', {
        startBtn: !!startBtn,
        stopBtn: !!stopBtn,
        statusDiv: !!statusDiv
    });

    let tabId = null;

    // 초기화 함수
    async function initialize() {
        try {
            // 현재 탭 ID 가져오기
            const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
            tabId = tab.id;
            console.log('탭 ID:', tabId);

            await checkCurrentStatus();
        } catch (error) {
            console.error('초기화 오류:', error);
            updateUI(false, parseInt(intervalInput.value));
        }
    }

    async function checkCurrentStatus() {
        try {
            // 저장된 설정 불러오기 및 현재 상태 확인
            const result = await chrome.storage.local.get([`refresh_${tabId}`]);
            const refreshData = result[`refresh_${tabId}`];

            console.log('Storage 데이터:', refreshData);

            // localStorage도 확인해보기 (content script에서 사용하는 저장소)
            let localStorageActive = false;
            try {
                const localResult = await chrome.scripting.executeScript({
                    target: { tabId: tabId },
                    func: () => {
                        return {
                            active: localStorage.getItem('autoRefreshActive'),
                            interval: localStorage.getItem('autoRefreshInterval')
                        };
                    }
                });
                localStorageActive = localResult[0].result.active === 'true';
                console.log('localStorage 상태:', localResult[0].result);
            } catch (error) {
                console.log('localStorage 확인 실패:', error);
            }

            // Storage 또는 localStorage 중 하나라도 활성화되어 있으면 활성 상태로 판단
            const isActive = (refreshData && refreshData.active) || localStorageActive;
            const interval = refreshData ? refreshData.interval : parseInt(intervalInput.value);

            console.log(`최종 판단: isActive=${isActive}, interval=${interval}`);

            if (isActive) {
                updateUI(true, interval);
                startCountdown(interval);
            } else {
                updateUI(false, parseInt(intervalInput.value));
            }
        } catch (error) {
            console.error('상태 확인 오류:', error);
            updateUI(false, parseInt(intervalInput.value));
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
        console.log('중지 버튼 클릭됨');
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
        console.log(`UI 업데이트: isActive=${isActive}, interval=${interval}`);

        if (isActive) {
            statusDiv.textContent = `${interval}초마다 자동 새로고침 중 (텍스트 감지 활성화)`;
            statusDiv.className = 'status active';
            startBtn.disabled = true;
            stopBtn.disabled = false;
            intervalInput.disabled = true;
            stopTextsInput.disabled = true;
            console.log('중지 버튼 활성화됨');
        } else {
            statusDiv.textContent = '현재 페이지의 자동 새로고침이 비활성화되어 있습니다';
            statusDiv.className = 'status inactive';
            startBtn.disabled = false;
            stopBtn.disabled = true;
            intervalInput.disabled = false;
            stopTextsInput.disabled = false;
            console.log('시작 버튼 활성화됨');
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