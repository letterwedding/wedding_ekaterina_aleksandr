(function () {
    'use strict';

    // The ceremony starts at 16:30 in Samara (UTC+4).
    var weddingTime = new Date('2027-02-27T16:30:00+04:00').getTime();

    function setDigits(groupId, value, minLength) {
        var group = document.getElementById(groupId);
        if (!group) return;
        var digits = String(value).padStart(minLength, '0');
        var boxes = group.querySelectorAll('.sm-timer-time_number');
        boxes.forEach(function (box, index) {
            box.style.display = index < digits.length ? '' : 'none';
            if (index < digits.length) {
                box.querySelector('span').textContent = digits[index];
            }
        });
    }

    function updateCountdown() {
        var seconds = Math.max(0, Math.floor((weddingTime - Date.now()) / 1000));
        setDigits('days', Math.floor(seconds / 86400), 1);
        setDigits('hours', Math.floor(seconds / 3600) % 24, 2);
        setDigits('minutes', Math.floor(seconds / 60) % 60, 2);
        setDigits('seconds', seconds % 60, 2);
    }

    function updateFloatingButton() {
        var button = document.querySelector('.sm-mob-btn');
        var form = document.getElementById('rsvp-form');
        if (!button || !form) return;
        var bounds = form.getBoundingClientRect();
        button.classList.toggle('sm-hidden_slow', window.scrollY < window.innerHeight / 2 || bounds.top < window.innerHeight);
    }

    function boot() {
        updateCountdown();
        window.setInterval(updateCountdown, 1000);
        updateFloatingButton();
        window.addEventListener('scroll', updateFloatingButton, { passive: true });
        window.addEventListener('resize', updateFloatingButton);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }
})();
