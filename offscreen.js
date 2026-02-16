let audioContext = null;

async function getAudioContext() {
    if (!audioContext || audioContext.state === 'closed') {
        audioContext = new (self.AudioContext || self.webkitAudioContext)();
    }

    if (audioContext.state === 'suspended') {
        await audioContext.resume();
    }

    return audioContext;
}

function playAlarmBeep(ctx, frequency, startTime, duration) {
    const oscillator = ctx.createOscillator();
    const gainNode = ctx.createGain();

    oscillator.connect(gainNode);
    gainNode.connect(ctx.destination);

    oscillator.frequency.setValueAtTime(frequency, startTime);
    oscillator.type = 'square';

    gainNode.gain.setValueAtTime(0, startTime);
    gainNode.gain.linearRampToValueAtTime(0.5, startTime + 0.01);
    gainNode.gain.exponentialRampToValueAtTime(0.01, startTime + duration);

    oscillator.start(startTime);
    oscillator.stop(startTime + duration);
}

function playFallbackAlarm() {
    for (let i = 0; i < 6; i++) {
        setTimeout(() => {
            const audio = new Audio('data:audio/wav;base64,UklGRu4AAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YcoAAACBhYqFbF1fdJivrJBhNjVgodDbq2EcBj+a2/LDciUFLIHO8tiJNwgZaLvt559NEAxQp+PwtmMcBjiR1/LMeSwFJHfH8N2QQAoUXrTp66hVFApGn+DyvmMZBSOq4/Kgfh8DH3m68e6hdRULLnfI6e2qlhELM4TH7+3kuXcWC2Kg4O2Nvi8FhQP/');
            audio.volume = 1.0;
            audio.playbackRate = 1.5;
            audio.play().catch(() => {});
        }, i * 300);
    }
}

async function playAlarm() {
    try {
        const ctx = await getAudioContext();
        const currentTime = ctx.currentTime;

        playAlarmBeep(ctx, 1200, currentTime, 0.2);
        playAlarmBeep(ctx, 1200, currentTime + 0.25, 0.2);
        playAlarmBeep(ctx, 1200, currentTime + 0.5, 0.2);

        playAlarmBeep(ctx, 1500, currentTime + 1.0, 0.2);
        playAlarmBeep(ctx, 1500, currentTime + 1.25, 0.2);
        playAlarmBeep(ctx, 1500, currentTime + 1.5, 0.2);

        playAlarmBeep(ctx, 1800, currentTime + 2.0, 0.15);
        playAlarmBeep(ctx, 1800, currentTime + 2.2, 0.15);
        playAlarmBeep(ctx, 1800, currentTime + 2.4, 0.15);
        playAlarmBeep(ctx, 1800, currentTime + 2.6, 0.15);
    } catch (e) {
        playFallbackAlarm();
    }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.action === 'offscreenPlayAlarm') {
        playAlarm()
            .then(() => sendResponse({ success: true }))
            .catch(() => sendResponse({ success: false }));
        return true;
    }
});
