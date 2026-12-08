(function () {
    'use strict';
    var form = document.getElementById('rsvp-form');
    if (!form) return;
    var status = document.getElementById('rsvp-status');
    var button = form.querySelector('[type="submit"]');
    var pending = null;
    var busy = false;

    function validEndpoint(value) {
        try {
            var url = new URL(value);
            return url.protocol === 'https:' && url.hostname === 'script.google.com' && /^\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(url.pathname) && !url.search && !url.hash;
        } catch (error) { return false; }
    }

    function randomId() {
        if (crypto.randomUUID) return crypto.randomUUID();
        return '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, function (c) {
            return (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16);
        });
    }

    function show(message, kind) {
        status.textContent = message;
        status.dataset.state = kind || '';
    }

    function readStatus(endpoint, requestId) {
        return new Promise(function (resolve, reject) {
            var callback = 'rsvp_' + randomId().replace(/-/g, '');
            var script = document.createElement('script');
            var url = new URL(endpoint);
            url.searchParams.set('action', 'status');
            url.searchParams.set('requestId', requestId);
            url.searchParams.set('callback', callback);
            url.searchParams.set('t', String(Date.now()));
            function cleanup() {
                clearTimeout(timer);
                script.remove();
                delete window[callback];
            }
            var timer = setTimeout(function () {
                cleanup();
                reject(new Error('Не удалось получить подтверждение. Попробуйте ещё раз — повторная отправка не создаст дубль.'));
            }, 12000);
            window[callback] = function (result) { cleanup(); resolve(result); };
            script.onerror = function () {
                cleanup();
                reject(new Error('Не удалось связаться с сервисом. Проверьте интернет и попробуйте ещё раз.'));
            };
            script.src = url.toString();
            document.head.appendChild(script);
        });
    }

    async function waitForSaved(endpoint, requestId) {
        for (var attempt = 0; attempt < 10; attempt++) {
            var result = await readStatus(endpoint, requestId);
            if (!result || result.requestId !== requestId) throw new Error('Сервис не подтвердил сохранение. Попробуйте ещё раз.');
            if (result.error) throw new Error(result.error);
            if (result.ok === true) return;
            await new Promise(function (resolve) { setTimeout(resolve, 1500); });
        }
        throw new Error('Подтверждение пока не получено. Попробуйте ещё раз — повторная отправка не создаст дубль.');
    }

    form.addEventListener('submit', async function (event) {
        event.preventDefault();
        if (busy || !form.reportValidity()) return;
        var values = new FormData(form);
        var name = String(values.get('guest_name') || '').trim();
        var attendance = values.get('registry_attendance');
        var drinks = values.getAll('drinks');
        var other = String(values.get('other_drink') || '').trim();
        if (name.length < 2) { show('Пожалуйста, укажите фамилию и имя.', 'error'); return; }
        if (!drinks.length && !other) { show('Пожалуйста, выберите напиток или укажите свой вариант.', 'error'); return; }
        var endpoint = (window.RSVP_CONFIG && window.RSVP_CONFIG.endpoint || '').trim();
        if (!validEndpoint(endpoint)) { show('Приём ответов скоро откроется. Пожалуйста, зайдите чуть позже.', 'error'); return; }
        var data = { wedding: 'aleksandr-ekaterina-2027-02-27', name: name, attendance: attendance, drinks: drinks, other: other, website: String(values.get('website') || '') };
        var fingerprint = JSON.stringify(data);
        if (!pending || pending.fingerprint !== fingerprint) pending = { fingerprint: fingerprint, id: randomId() };
        data.requestId = pending.id;
        busy = true;
        button.disabled = true;
        form.querySelectorAll('input').forEach(function (input) { input.disabled = true; });
        button.textContent = 'Отправляем…';
        form.setAttribute('aria-busy', 'true');
        show('Сохраняем ваш ответ…');
        var controller = new AbortController();
        var timeout = setTimeout(function () { controller.abort(); }, 20000);
        try {
            // The opaque POST response is not treated as a successful write.
            // Success is checked separately by random request ID, without exposing guest data.
            try {
                await fetch(endpoint, { method: 'POST', mode: 'no-cors', redirect: 'follow', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(data), signal: controller.signal });
            } catch (error) {
                // Google may have saved the row before a redirect/network error.
            } finally { clearTimeout(timeout); }
            await waitForSaved(endpoint, pending.id);
            show('Спасибо! Ваш ответ сохранён. Будем рады видеть вас на нашей свадьбе!', 'success');
            button.textContent = 'Ответ отправлен';
            form.querySelectorAll('input').forEach(function (input) { input.disabled = true; });
        } catch (error) {
            show(error.message || 'Не удалось отправить ответ. Попробуйте ещё раз.', 'error');
            button.disabled = false;
            form.querySelectorAll('input').forEach(function (input) { input.disabled = false; });
            button.textContent = 'Отправить ответ';
        } finally {
            busy = false;
            form.removeAttribute('aria-busy');
        }
    });
})();
