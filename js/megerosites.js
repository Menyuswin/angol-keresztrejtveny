/* Oldalon beluli megerosito ablak a window.confirm() helyett.
 * (Az artifact-nezetben a confirm() mindig "nem"-et ad, es iPaden is
 * kenyelmesebb egy sajat, nagy gombos ablak.)
 *
 *   Megerosit('Biztosan...?', 'Igen, törlöm').then(function (igen) { ... });
 */
(function (global) {
  'use strict';

  var ablak = null;

  function felepit() {
    ablak = document.createElement('dialog');
    ablak.className = 'megerosites';
    ablak.innerHTML =
      '<p class="megerosites-szoveg"></p>' +
      '<div class="megerosites-gombok">' +
      '  <button type="button" class="gomb" data-valasz="nem">Mégse</button>' +
      '  <button type="button" class="gomb gomb-elsodleges" data-valasz="igen"></button>' +
      '</div>';
    document.body.appendChild(ablak);
  }

  global.Megerosit = function (szoveg, igenFelirat) {
    if (!ablak) felepit();
    ablak.querySelector('.megerosites-szoveg').textContent = szoveg;
    ablak.querySelector('[data-valasz="igen"]').textContent = igenFelirat || 'Igen';

    return new Promise(function (megold) {
      function vege(valasz) {
        ablak.removeEventListener('click', kattintas);
        ablak.removeEventListener('cancel', megszakitas);
        if (ablak.open) ablak.close();
        megold(valasz);
      }
      function kattintas(e) {
        var gomb = e.target.closest('[data-valasz]');
        if (gomb) vege(gomb.dataset.valasz === 'igen');
        else if (e.target === ablak) vege(false);   // kattintas a hatterre
      }
      function megszakitas(e) { e.preventDefault(); vege(false); }

      ablak.addEventListener('click', kattintas);
      ablak.addEventListener('cancel', megszakitas);
      if (ablak.showModal) ablak.showModal(); else ablak.setAttribute('open', '');
      ablak.querySelector('[data-valasz="nem"]').focus();
    });
  };
})(window);
