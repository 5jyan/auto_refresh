// 탭이 닫힐 때 관련 설정 삭제
chrome.tabs.onRemoved.addListener(async (tabId) => {
    await chrome.storage.local.remove([`refresh_${tabId}`]);
});

// 탭 URL이 변경될 때 새로고침 중지
chrome.tabs.onUpdated.addListener(async (tabId, changeInfo) => {
    if (changeInfo.url) {
        // URL이 변경되면 해당 탭의 새로고침 설정 삭제
        await chrome.storage.local.remove([`refresh_${tabId}`]);
    }
});

// 확장 프로그램이 설치될 때 초기화
chrome.runtime.onInstalled.addListener(() => {
    console.log('자동 새로고침 확장 프로그램이 설치되었습니다.');
});

// 확장 프로그램 시작 시 모든 기존 설정 정리
chrome.runtime.onStartup.addListener(async () => {
    // 모든 새로고침 설정 삭제 (브라우저 재시작 시)
    const allData = await chrome.storage.local.get();
    const keysToRemove = Object.keys(allData).filter(key => key.startsWith('refresh_'));

    if (keysToRemove.length > 0) {
        await chrome.storage.local.remove(keysToRemove);
    }
});

// content script에서 자동 중지 알림 받기
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.action === 'refreshStopped' && sender.tab) {
        // 해당 탭의 설정 제거
        chrome.storage.local.remove([`refresh_${sender.tab.id}`]);
        sendResponse({ success: true });
    }
});