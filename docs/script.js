(function () {
  "use strict";

  var root = document.documentElement;
  var THEME_KEY = "dial-landing-theme";

  function getStoredTheme() {
    try {
      return localStorage.getItem(THEME_KEY);
    } catch (_) {
      return null;
    }
  }

  var stored = getStoredTheme();
  if (stored === "light" || stored === "dark") {
    root.setAttribute("data-theme", stored);
  }

  var themeToggle = document.querySelector("[data-theme-toggle]");
  if (themeToggle) {
    themeToggle.addEventListener("click", function () {
      var current = root.getAttribute("data-theme");
      if (!current) {
        current = window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
      }
      var next = current === "dark" ? "light" : "dark";
      root.setAttribute("data-theme", next);
      try {
        localStorage.setItem(THEME_KEY, next);
      } catch (_) {}
      themeToggle.setAttribute(
        "aria-label",
        next === "dark" ? themeToggle.getAttribute("data-label-light") || "Switch to light theme" : themeToggle.getAttribute("data-label-dark") || "Switch to dark theme"
      );
    });
  }

  document.querySelectorAll("[data-lang-switch]").forEach(function (link) {
    var href = link.getAttribute("href");
    if (window.location.hash) {
      link.setAttribute("href", href + window.location.hash);
    }
  });

  var revealEls = document.querySelectorAll(".reveal");
  if ("IntersectionObserver" in window && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    var io = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add("visible");
            io.unobserve(entry.target);
          }
        });
      },
      { rootMargin: "0px 0px -40px 0px", threshold: 0.08 }
    );
    revealEls.forEach(function (el) {
      io.observe(el);
    });
  } else {
    revealEls.forEach(function (el) {
      el.classList.add("visible");
    });
  }

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      var timeout = new Promise(function (_, reject) {
        setTimeout(function () {
          reject(new Error("clipboard timeout"));
        }, 700);
      });
      return Promise.race([navigator.clipboard.writeText(text), timeout]).catch(function () {
        return legacyCopy(text);
      });
    }
    return legacyCopy(text);
  }

  function legacyCopy(text) {
    return new Promise(function (resolve, reject) {
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand("copy") ? resolve() : reject();
      } catch (err) {
        reject(err);
      } finally {
        document.body.removeChild(ta);
      }
    });
  }

  document.querySelectorAll("[data-copy], [data-copy-target]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var text = btn.getAttribute("data-copy");
      var targetSel = btn.getAttribute("data-copy-target");
      if (targetSel) {
        var target = document.querySelector(targetSel);
        if (!target) return;
        if (target.hasAttribute("data-password-source")) {
          text = target.getAttribute("data-password-source");
        } else if (target.hasAttribute("data-totp-source")) {
          text = target.getAttribute("data-totp-source");
        } else {
          text = target.textContent.trim();
        }
      }
      if (!text) return;

      copyText(text).then(function () {
        var label = btn.getAttribute("data-copied-label") || "Copied";
        var iconDefault = btn.querySelector(".icon-default");
        var iconDone = btn.querySelector(".icon-done");
        if (iconDefault && iconDone) {
          iconDefault.hidden = true;
          iconDone.hidden = false;
          setTimeout(function () {
            iconDefault.hidden = false;
            iconDone.hidden = true;
          }, 1600);
        } else {
          if (!btn.dataset.originalText) {
            btn.dataset.originalText = btn.textContent;
          }
          btn.textContent = label;
          btn.classList.add("copied");
          setTimeout(function () {
            btn.textContent = btn.dataset.originalText;
            btn.classList.remove("copied");
          }, 1800);
        }

        if (btn.hasAttribute("data-clip-clear")) {
          startClipboardTimer();
        }
      }).catch(function () {});
    });
  });

  var clipTimerId = null;
  var clipStatus = document.getElementById("clip-status");
  var clearTemplate = clipStatus ? clipStatus.getAttribute("data-template") || "Clipboard clears in {s}s" : "";

  function startClipboardTimer() {
    if (!clipStatus) return;
    if (clipTimerId) clearInterval(clipTimerId);
    var remaining = 20;
    clipStatus.hidden = false;
    clipStatus.textContent = clearTemplate.replace("{s}", String(remaining));
    clipTimerId = setInterval(function () {
      remaining -= 1;
      if (remaining <= 0) {
        clearInterval(clipTimerId);
        clipTimerId = null;
        clipStatus.hidden = true;
        if (navigator.clipboard && window.isSecureContext) {
          navigator.clipboard.writeText("").catch(function () {});
        }
      } else {
        clipStatus.textContent = clearTemplate.replace("{s}", String(remaining));
      }
    }, 1000);
  }

  function base32ToBytes(base32) {
    var alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
    var clean = base32.toUpperCase().replace(/[^A-Z2-7]/g, "");
    var bits = 0;
    var value = 0;
    var out = [];
    for (var i = 0; i < clean.length; i++) {
      value = (value << 5) | alphabet.indexOf(clean[i]);
      bits += 5;
      if (bits >= 8) {
        bits -= 8;
        out.push((value >>> bits) & 0xff);
      }
    }
    return new Uint8Array(out);
  }

  function hotpTruncate(hmacBytes) {
    var offset = hmacBytes[hmacBytes.length - 1] & 0x0f;
    var code =
      ((hmacBytes[offset] & 0x7f) << 24) |
      ((hmacBytes[offset + 1] & 0xff) << 16) |
      ((hmacBytes[offset + 2] & 0xff) << 8) |
      (hmacBytes[offset + 3] & 0xff);
    return String(code % 1000000).padStart(6, "0");
  }

  var keyCache = {};

  function computeTotp(secret, counter) {
    var bytes = base32ToBytes(secret);
    var counterBuf = new ArrayBuffer(8);
    var view = new DataView(counterBuf);
    view.setUint32(4, counter >>> 0, false);
    view.setUint32(0, Math.floor(counter / 4294967296), false);

    if (window.crypto && window.crypto.subtle) {
      var promise = keyCache[secret]
        ? Promise.resolve(keyCache[secret])
        : window.crypto.subtle
            .importKey("raw", bytes, { name: "HMAC", hash: "SHA-1" }, false, ["sign"])
            .then(function (key) {
              keyCache[secret] = key;
              return key;
            });

      return promise
        .then(function (key) {
          return window.crypto.subtle.sign("HMAC", key, counterBuf);
        })
        .then(function (sig) {
          return hotpTruncate(new Uint8Array(sig));
        });
    }

    return new Promise(function (resolve) {
      var hash = 2166136261;
      var str = secret + ":" + counter;
      for (var i = 0; i < str.length; i++) {
        hash ^= str.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
      }
      resolve(String(Math.abs(hash) % 1000000).padStart(6, "0"));
    });
  }

  var mockup = document.getElementById("vault-mockup");
  if (mockup) {
    var itemButtons = Array.prototype.slice.call(mockup.querySelectorAll(".item-row"));
    var detailAvatar = document.getElementById("detail-avatar");
    var detailTitle = document.getElementById("detail-title");
    var detailUser = document.getElementById("detail-user");
    var detailPass = document.getElementById("detail-pass");
    var detailTag = document.getElementById("detail-tag");
    var passInputProxy = document.getElementById("password-proxy");
    var totpCodeEl = document.getElementById("totp-code");
    var totpSecsEl = document.getElementById("totp-secs");
    var totpBar = mockup.querySelector(".dial-ring .bar");
    var eyeOpen = mockup.querySelector("[data-eye-open]");
    var eyeClosed = mockup.querySelector("[data-eye-closed]");
    var revealBtn = mockup.querySelector("[data-reveal-pass]");

    var activeSecret = "JBSWY3DPEHPK3PXP";
    var activePassword = "Tr0ub4dor&3-Dial!";
    var revealed = false;
    var lastCounter = -1;

    function renderPassword() {
      if (!detailPass) return;
      detailPass.textContent = revealed ? activePassword : "••••••••••••••";
      detailPass.setAttribute("data-password-source", activePassword);
      if (eyeOpen && eyeClosed) {
        eyeOpen.hidden = revealed;
        eyeClosed.hidden = !revealed;
      }
      if (revealBtn) {
        revealBtn.setAttribute("aria-pressed", revealed ? "true" : "false");
      }
      if (passInputProxy) {
        passInputProxy.setAttribute("data-password-source", activePassword);
      }
    }

    function renderCode(code) {
      var formatted = code.slice(0, 3) + " " + code.slice(3);
      if (totpCodeEl) {
        var sep = document.createElement("span");
        sep.textContent = " ";
        totpCodeEl.replaceChildren(
          document.createTextNode(code.slice(0, 3)),
          sep,
          document.createTextNode(code.slice(3))
        );
        totpCodeEl.setAttribute("data-totp-source", code);
        totpCodeEl.setAttribute("aria-label", formatted);
      }
      if (passInputProxy) {
        passInputProxy.setAttribute("data-totp-source", code);
      }
    }

    function tickTotp() {
      var nowSec = Math.floor(Date.now() / 1000);
      var counter = Math.floor(nowSec / 30);
      var remaining = 30 - (nowSec % 30);
      if (totpSecsEl) totpSecsEl.textContent = String(remaining);
      if (totpBar) {
        var circumference = 125.66;
        totpBar.style.strokeDashoffset = (circumference * (remaining / 30)).toFixed(2);
      }
      if (counter !== lastCounter) {
        lastCounter = counter;
        computeTotp(activeSecret, counter).then(renderCode);
      }
    }

    itemButtons.forEach(function (btn) {
      btn.addEventListener("click", function () {
        itemButtons.forEach(function (b) {
          b.classList.toggle("active", b === btn);
          b.setAttribute("aria-selected", b === btn ? "true" : "false");
        });
        var title = btn.getAttribute("data-title") || "Vault";
        if (detailTitle) detailTitle.textContent = title;
        if (detailAvatar) detailAvatar.textContent = title.trim().charAt(0).toUpperCase();
        if (detailUser) {
          detailUser.textContent = btn.getAttribute("data-user") || "";
          detailUser.setAttribute("data-raw", btn.getAttribute("data-user") || "");
        }
        if (detailTag) detailTag.textContent = btn.getAttribute("data-tag") || "";
        activePassword = btn.getAttribute("data-pass") || "";
        activeSecret = btn.getAttribute("data-secret") || "JBSWY3DPEHPK3PXP";
        revealed = false;
        lastCounter = -1;
        renderPassword();
        tickTotp();
      });
    });

    if (revealBtn) {
      revealBtn.addEventListener("click", function () {
        revealed = !revealed;
        renderPassword();
      });
    }

    renderPassword();
    tickTotp();
    setInterval(tickTotp, 250);
  }
})();
