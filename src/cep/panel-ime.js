(function () {
  'use strict';
  if (!/^Win/i.test(window.navigator.platform)) return;

  var message = document.getElementById('msg');
  var chat = document.getElementById('page-chat');
  var restore = false;

  window.addEventListener('blur', function () {
    if (document.activeElement !== message) return;
    restore = true;
    // CEP can retain the focused element across app switches. Release the
    // native IME's text client before returning to this same textarea.
    message.blur();
  });

  window.addEventListener('focus', function () {
    if (!restore) return;
    window.requestAnimationFrame(function () {
      if (!restore || !document.hasFocus()) return;
      restore = false;
      // A click that activated the panel may have focused another control.
      if (!chat.hidden && document.activeElement === document.body) {
        message.focus({ preventScroll: true });
      }
    });
  });
})();
