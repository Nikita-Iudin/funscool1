(function () {
  "use strict";

  document.getElementById("year").textContent = new Date().getFullYear();

  /* ---------------------------------------------------------------------
     Gallery slider — native scroll-snap track, arrow buttons scroll by
     one slide width at a time.
     ------------------------------------------------------------------- */
  (function () {
    var track = document.querySelector("[data-gallery-track]");
    if (!track) return;

    var prevBtn = document.querySelector("[data-gallery-prev]");
    var nextBtn = document.querySelector("[data-gallery-next]");

    function slideStep() {
      var slide = track.querySelector(".gallery__slide");
      if (!slide) return track.clientWidth;
      var gap = parseFloat(getComputedStyle(track).columnGap || getComputedStyle(track).gap || 0);
      return slide.getBoundingClientRect().width + gap;
    }

    if (prevBtn) prevBtn.addEventListener("click", function () {
      track.scrollBy({ left: -slideStep(), behavior: "smooth" });
    });
    if (nextBtn) nextBtn.addEventListener("click", function () {
      track.scrollBy({ left: slideStep(), behavior: "smooth" });
    });
  })();

  /* ---------------------------------------------------------------------
     Space showcase slider — one big slide at a time, crossfade, with a
     clickable thumbnail rail kept in sync.
     ------------------------------------------------------------------- */
  (function () {
    var stage = document.querySelector("[data-space-stage]");
    if (!stage) return;

    var slides = Array.prototype.slice.call(stage.querySelectorAll("[data-space-slide]"));
    var thumbs = Array.prototype.slice.call(document.querySelectorAll("[data-space-goto]"));
    var prevBtn = document.querySelector("[data-space-prev]");
    var nextBtn = document.querySelector("[data-space-next]");
    var current = 0;

    function goTo(index) {
      current = (index + slides.length) % slides.length;
      slides.forEach(function (slide, i) { slide.classList.toggle("is-active", i === current); });
      thumbs.forEach(function (thumb, i) { thumb.classList.toggle("is-active", i === current); });
      var activeThumb = thumbs[current];
      if (activeThumb) activeThumb.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
    }

    if (prevBtn) prevBtn.addEventListener("click", function () { goTo(current - 1); });
    if (nextBtn) nextBtn.addEventListener("click", function () { goTo(current + 1); });
    thumbs.forEach(function (thumb, i) {
      thumb.addEventListener("click", function () { goTo(i); });
    });
  })();

  /* ---------------------------------------------------------------------
     Attribution: remember the first UTM / referrer for this session so the
     source survives even if the form is submitted a few pages later.
     ------------------------------------------------------------------- */
  var ATTRIBUTION_KEY = "fs_attribution";

  function captureAttribution() {
    if (sessionStorage.getItem(ATTRIBUTION_KEY)) return; // first touch already saved

    var params = new URLSearchParams(window.location.search);
    var utmKeys = ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content"];
    var data = {};

    utmKeys.forEach(function (key) {
      if (params.has(key)) data[key] = params.get(key);
    });

    var hasUtm = Object.keys(data).length > 0;

    if (!hasUtm && document.referrer && document.referrer.indexOf(window.location.origin) !== 0) {
      data.referrer = document.referrer;
    }

    data.landing_page = window.location.href;

    sessionStorage.setItem(ATTRIBUTION_KEY, JSON.stringify(data));
  }

  function getAttribution() {
    try {
      return JSON.parse(sessionStorage.getItem(ATTRIBUTION_KEY) || "{}");
    } catch (e) {
      return {};
    }
  }

  captureAttribution();

  /* ---------------------------------------------------------------------
     Generic slide/fade overlay controller (used by burger menu + modal)
     ------------------------------------------------------------------- */
  function createOverlay(el, opts) {
    opts = opts || {};
    var openTriggers = document.querySelectorAll(opts.openSelector);
    var closeTriggers = el.querySelectorAll(opts.closeSelector || "[data-close]");
    var lastFocused = null;

    function open() {
      lastFocused = document.activeElement;
      el.classList.add("is-visible");
      if (opts.bodyClass) document.body.classList.add(opts.bodyClass);
      // force reflow so the transition actually runs
      void el.offsetWidth;
      requestAnimationFrame(function () {
        el.classList.add("is-open");
      });
      el.setAttribute("aria-hidden", "false");
      if (opts.onOpen) opts.onOpen();
    }

    function close() {
      el.classList.remove("is-open");
      if (opts.bodyClass) document.body.classList.remove(opts.bodyClass);
      el.setAttribute("aria-hidden", "true");
      if (opts.onClose) opts.onClose();
      var duration = opts.closeDelay || 600;
      window.setTimeout(function () {
        if (!el.classList.contains("is-open")) {
          el.classList.remove("is-visible");
        }
      }, duration);
      if (lastFocused) lastFocused.focus({ preventScroll: true });
    }

    openTriggers.forEach(function (btn) {
      btn.addEventListener("click", function (e) {
        e.preventDefault();
        open();
      });
    });

    closeTriggers.forEach(function (btn) {
      btn.addEventListener("click", function (e) {
        e.preventDefault();
        close();
      });
    });

    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && el.classList.contains("is-open")) close();
    });

    return { open: open, close: close };
  }

  /* Burger menu ---------------------------------------------------------*/
  var burgerBtn = document.getElementById("burgerBtn");
  var burgerMenu = document.getElementById("burgerMenu");

  var burger = createOverlay(burgerMenu, {
    openSelector: "#burgerBtn",
    closeSelector: "[data-close-burger]",
    bodyClass: "burger-open",
    onOpen: function () { burgerBtn.setAttribute("aria-expanded", "true"); },
    onClose: function () { burgerBtn.setAttribute("aria-expanded", "false"); }
  });

  /* Request modal ---------------------------------------------------------*/
  var requestModal = document.getElementById("requestModal");
  var modal = createOverlay(requestModal, {
    openSelector: "[data-open-modal]",
    closeSelector: "[data-close-modal]",
    closeDelay: 450,
    onOpen: function () {
      // if the modal was opened from inside the burger menu, close the menu too
      if (burgerMenu.classList.contains("is-open")) burger.close();
    }
  });

  /* ---------------------------------------------------------------------
     Request form submission -> send.php (Telegram + email + JSON log)
     Bound to every matching form on the page (modal + inline sections).
     ------------------------------------------------------------------- */
  function bindRequestForm(form, messageEl, onSuccess) {
    if (!form || !messageEl) return;
    var submitBtn = form.querySelector(".btn--submit");

    function showMessage(text, type) {
      messageEl.textContent = text;
      messageEl.hidden = false;
      messageEl.className = "form-message " + (type === "success" ? "is-success" : "is-error");
    }

    form.addEventListener("submit", function (e) {
      e.preventDefault();

      // honeypot: bots fill every field, humans never see this one
      if (form.website.value) return;

      if (!form.checkValidity()) {
        form.reportValidity();
        return;
      }

      submitBtn.disabled = true;
      submitBtn.querySelector(".btn__text").textContent = "Отправляем…";

      var formData = new FormData(form);
      var attribution = getAttribution();
      Object.keys(attribution).forEach(function (key) {
        formData.append(key, attribution[key]);
      });
      formData.append("page_url", window.location.href);

      fetch("send.php", {
        method: "POST",
        headers: { "Accept": "application/json" },
        body: formData
      })
        .then(function (res) { return res.json(); })
        .then(function (data) {
          if (data.success) {
            showMessage("Спасибо! Заявка отправлена, мы скоро свяжемся с вами.", "success");
            form.reset();
            if (onSuccess) onSuccess(messageEl);
          } else {
            showMessage(data.error || "Не удалось отправить заявку. Попробуйте позже.", "error");
          }
        })
        .catch(function () {
          showMessage("Ошибка соединения. Проверьте интернет и попробуйте снова.", "error");
        })
        .finally(function () {
          submitBtn.disabled = false;
          submitBtn.querySelector(".btn__text").textContent = "Отправить";
        });
    });
  }

  bindRequestForm(
    document.getElementById("requestForm"),
    document.getElementById("formMessage"),
    function (messageEl) {
      window.setTimeout(function () { modal.close(); messageEl.hidden = true; }, 2200);
    }
  );

  bindRequestForm(
    document.getElementById("inlineRequestForm"),
    document.getElementById("inlineFormMessage"),
    function (messageEl) {
      window.setTimeout(function () { messageEl.hidden = true; }, 4000);
    }
  );
})();
