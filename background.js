const OFFSCREEN_URL = 'offscreen.html';

async function ensureOffscreenDocument() {
    if (!chrome.offscreen) {
        return;
    }

    const hasDocument = chrome.offscreen.hasDocument
        ? await chrome.offscreen.hasDocument()
        : false;

    if (hasDocument) {
        return;
    }

    await chrome.offscreen.createDocument({
        url: OFFSCREEN_URL,
        reasons: ['AUDIO_PLAYBACK'],
        justification: 'Play alarm audio even when tabs are backgrounded.'
    });
}

// ??씠 ?ロ옄 ??愿???ㅼ젙 ??젣
chrome.tabs.onRemoved.addListener(async (tabId) => {
    await chrome.storage.local.remove([`refresh_${tabId}`]);
});

// ??URL??蹂寃쎈맆 ???덈줈怨좎묠 以묒?
chrome.tabs.onUpdated.addListener(async (tabId, changeInfo) => {
    if (changeInfo.url) {
        // URL??蹂寃쎈릺硫??대떦 ??쓽 ?덈줈怨좎묠 ?ㅼ젙 ??젣
        await chrome.storage.local.remove([`refresh_${tabId}`]);
    }
});

// ?뺤옣 ?꾨줈洹몃옩???ㅼ튂????珥덇린??
chrome.runtime.onInstalled.addListener(() => {
    console.log('?먮룞 ?덈줈怨좎묠 ?뺤옣 ?꾨줈洹몃옩???ㅼ튂?섏뿀?듬땲??');
});

// ?뺤옣 ?꾨줈洹몃옩 ?쒖옉 ??紐⑤뱺 湲곗〈 ?ㅼ젙 ?뺣━
chrome.runtime.onStartup.addListener(async () => {
    // 紐⑤뱺 ?덈줈怨좎묠 ?ㅼ젙 ??젣 (釉뚮씪?곗? ?ъ떆????
    const allData = await chrome.storage.local.get();
    const keysToRemove = Object.keys(allData).filter(key => key.startsWith('refresh_'));

    if (keysToRemove.length > 0) {
        await chrome.storage.local.remove(keysToRemove);
    }
});

// content script?먯꽌 ?먮룞 以묒? ?뚮┝ 諛쏄린
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.action === 'offscreenPlayAlarm') {
        return;
    }

    if (message.action === 'playAlarm') {
        (async () => {
            try {
                await ensureOffscreenDocument();
                chrome.runtime.sendMessage({ action: 'offscreenPlayAlarm' });
                sendResponse({ success: true });
            } catch (e) {
                sendResponse({ success: false });
            }
        })();
        return true;
    }

    if (message.action === 'refreshStopped' && sender.tab) {
        // ?대떦 ??쓽 ?ㅼ젙 ?쒓굅
        chrome.storage.local.remove([`refresh_${sender.tab.id}`]);
        sendResponse({ success: true });
    }
});
