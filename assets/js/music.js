(function () {
    'use strict';
    var audio = document.getElementById('wedding-audio');
    var button = document.getElementById('music-toggle');
    if (!audio || !button) return;
    var userPaused = false;

    function updateControl() {
        var playing = !audio.paused && !audio.ended;
        var label = playing ? 'Выключить музыку' : 'Включить музыку';
        button.setAttribute('aria-pressed', String(playing));
        button.setAttribute('aria-label', label);
        button.title = label;
    }

    function removeStartListeners() {
        document.removeEventListener('pointerdown', startOnGesture, true);
        document.removeEventListener('keydown', startOnGesture, true);
    }

    function tryStart() {
        if (userPaused) return;
        try {
            var attempt = audio.play();
            if (attempt && attempt.catch) attempt.catch(updateControl);
        } catch (error) { updateControl(); }
    }

    function startOnGesture(event) {
        if (event.target instanceof Element && event.target.closest('#music-toggle')) return;
        if (event.type === 'keydown' && (event.ctrlKey || event.metaKey || event.altKey || event.key === 'Escape')) return;
        tryStart();
    }

    button.addEventListener('click', function () {
        if (audio.paused) {
            userPaused = false;
            tryStart();
        } else {
            userPaused = true;
            audio.pause();
            removeStartListeners();
        }
        updateControl();
    });

    audio.addEventListener('playing', function () {
        if (userPaused) { audio.pause(); return; }
        removeStartListeners();
        updateControl();
    });
    audio.addEventListener('pause', updateControl);
    audio.addEventListener('error', function () {
        removeStartListeners();
        button.disabled = true;
        button.setAttribute('aria-label', 'Музыка недоступна');
        button.title = 'Музыка недоступна';
    });
    document.addEventListener('pointerdown', startOnGesture, { capture: true, passive: true });
    document.addEventListener('keydown', startOnGesture, true);
    updateControl();
    tryStart();
})();
