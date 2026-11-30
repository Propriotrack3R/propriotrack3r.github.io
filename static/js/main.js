(function () {
  'use strict';

  /* Nav */

  var nav = document.getElementById('nav');
  var navLinks = document.querySelector('.nav-links');
  var navToggle = document.getElementById('nav-toggle');

  window.addEventListener('scroll', function () {
    nav.classList.toggle('is-stuck', window.scrollY > 8);
  }, { passive: true });

  if (navToggle) {
    navToggle.addEventListener('click', function () {
      navLinks.classList.toggle('is-open');
    });
    navLinks.addEventListener('click', function (e) {
      if (e.target.tagName === 'A') navLinks.classList.remove('is-open');
    });
  }

  var linkFor = {};
  Array.prototype.forEach.call(navLinks.querySelectorAll('a'), function (a) {
    var id = a.getAttribute('href').slice(1);
    if (id) linkFor[id] = a;
  });

  var sectionObserver = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      var link = linkFor[entry.target.id];
      if (!link) return;
      if (entry.isIntersecting) {
        Object.keys(linkFor).forEach(function (k) { linkFor[k].classList.remove('is-active'); });
        link.classList.add('is-active');
      }
    });
  }, { rootMargin: '-45% 0px -50% 0px' });

  Object.keys(linkFor).forEach(function (id) {
    var el = document.getElementById(id);
    if (el) sectionObserver.observe(el);
  });

  /* Synchronized video groups */

  var RANGE_MAX = 1000;

  // Held down on a scrubber: playback updates must not move the handle.
  var scrubbing = false;
  ['pointerdown', 'touchstart', 'mousedown'].forEach(function (evt) {
    document.addEventListener(evt, function (e) {
      if (e.target.classList && e.target.classList.contains('scrub-range')) scrubbing = true;
    }, true);
  });
  ['pointerup', 'touchend', 'mouseup'].forEach(function (evt) {
    document.addEventListener(evt, function () { scrubbing = false; }, true);
  });

  function fmt(t) {
    if (!isFinite(t)) return '0:00';
    var m = Math.floor(t / 60);
    var s = Math.floor(t % 60);
    return m + ':' + (s < 10 ? '0' : '') + s;
  }

  function setRange(input, fraction) {
    input.value = Math.round(fraction * RANGE_MAX);
    input.style.setProperty('--pct', (fraction * 100).toFixed(2) + '%');
  }

  function initVideoGroup(section) {
    var clips = Array.prototype.slice.call(section.querySelectorAll('.cmp-card'))
      .map(function (card) {
        return {
          video: card.querySelector('.cmp-video'),
          range: card.querySelector('.scrub-range'),
          time: card.querySelector('.scrub-time'),
          wrap: card.querySelector('.video-wrap')
        };
      })
      .filter(function (c) { return c.video; });

    if (!clips.length) return;

    var videos = clips.map(function (c) { return c.video; });
    var tabs = section.querySelector('.pill-group');
    var master = section.querySelector('.master-scrub .scrub-range');
    var playPause = section.querySelector('.ctrl-playpause');
    var restart = section.querySelector('.ctrl-restart');
    var pausedByUser = false;

    function playAll() {
      videos.forEach(function (v) {
        var p = v.play();
        if (p && p.catch) p.catch(function () {});
      });
    }

    function pauseAll() {
      videos.forEach(function (v) { v.pause(); });
    }

    function syncPlayPauseLabel() {
      if (!playPause) return;
      var paused = videos[0].paused;
      playPause.querySelector('span').textContent = paused ? 'Play' : 'Pause';
      playPause.querySelector('svg').innerHTML = paused
        ? '<path d="M7 4l12 8-12 8z" fill="currentColor" stroke="none"/>'
        : '<rect x="6" y="5" width="4" height="14"></rect><rect x="14" y="5" width="4" height="14"></rect>';
    }

    // Clips differ in length, so positions are normalized to 0-1 rather than
    // seconds to keep every panel showing the same relative moment.
    function seekAll(fraction) {
      videos.forEach(function (v) {
        if (v.duration > 0) v.currentTime = fraction * v.duration;
      });
    }

    clips.forEach(function (clip) {
      var v = clip.video;

      function paint() {
        var f = v.duration > 0 ? v.currentTime / v.duration : 0;
        if (!scrubbing) setRange(clip.range, f);
        clip.time.textContent = fmt(v.currentTime) + ' / ' + fmt(v.duration);
        return f;
      }

      v.addEventListener('loadedmetadata', paint);
      v.addEventListener('timeupdate', function () {
        var f = paint();
        if (master && !scrubbing && clip === clips[0]) setRange(master, f);
      });

      clip.range.addEventListener('input', function () {
        var f = clip.range.value / RANGE_MAX;
        clip.range.style.setProperty('--pct', (f * 100).toFixed(2) + '%');
        if (v.duration > 0) v.currentTime = f * v.duration;
        clip.time.textContent = fmt(f * (v.duration || 0)) + ' / ' + fmt(v.duration);
      });
    });

    if (master) {
      master.addEventListener('input', function () {
        var f = master.value / RANGE_MAX;
        master.style.setProperty('--pct', (f * 100).toFixed(2) + '%');
        seekAll(f);
        clips.forEach(function (clip) {
          setRange(clip.range, f);
          clip.time.textContent = fmt(f * (clip.video.duration || 0)) + ' / ' + fmt(clip.video.duration);
        });
      });
    }

    if (tabs) {
      tabs.addEventListener('click', function (e) {
        var btn = e.target.closest('.pill');
        if (!btn) return;
        Array.prototype.forEach.call(tabs.querySelectorAll('.pill'), function (p) {
          p.classList.remove('is-active');
          p.setAttribute('aria-selected', 'false');
        });
        btn.classList.add('is-active');
        btn.setAttribute('aria-selected', 'true');

        if (btn.dataset.label) {
          Array.prototype.forEach.call(section.querySelectorAll('[data-seq-label]'), function (el) {
            el.textContent = btn.dataset.label;
          });
        }

        clips.forEach(function (clip) {
          var src = clip.video.dataset.srcTemplate.replace('{seq}', btn.dataset.seq);
          if (clip.video.getAttribute('src') === src) return;
          clip.wrap.classList.add('is-loading');
          clip.video.setAttribute('src', src);
          clip.video.load();
          setRange(clip.range, 0);
          clip.video.addEventListener('loadeddata', function once() {
            clip.wrap.classList.remove('is-loading');
            clip.video.removeEventListener('loadeddata', once);
          });
        });
        if (master) setRange(master, 0);
        if (!pausedByUser) playAll();
        syncPlayPauseLabel();
      });
    }

    if (playPause) {
      playPause.addEventListener('click', function () {
        if (videos[0].paused) { playAll(); pausedByUser = false; }
        else { pauseAll(); pausedByUser = true; }
        syncPlayPauseLabel();
      });
    }

    if (restart) {
      restart.addEventListener('click', function () {
        seekAll(0);
        clips.forEach(function (clip) { setRange(clip.range, 0); });
        if (master) setRange(master, 0);
        playAll();
        pausedByUser = false;
        syncPlayPauseLabel();
      });
    }

    // Only the section on screen plays, so offscreen clips cost nothing.
    new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting && !pausedByUser) playAll();
        else pauseAll();
      });
    }, { threshold: 0.15 }).observe(section);
  }

  Array.prototype.forEach.call(document.querySelectorAll('.video-group'), initVideoGroup);

})();
