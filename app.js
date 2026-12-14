/* GP App · Grin Proyectos — pantallas (fase 1: acceso y menú por rol) */
(function () {
  'use strict';

  const API_URL = ((window.GP_CONFIG && window.GP_CONFIG.API_URL) || '').trim();
  const CLAVE_TOKEN = 'gp_token';
  const $ = (id) => document.getElementById(id);

  const estado = { token: null, usuario: null, listas: {}, clientId: null };

  // ---------------------------------------------------------------- Menú por rol
  // Cada sección indica qué roles la ven y en qué fase se completa.
  const SECCIONES = [
    { id: 'inicio', titulo: 'Inicio', ico: '⌂', roles: ['Administrador', 'Administrativo'], fase: 4,
      texto: 'Tablero con órdenes por estado, agenda de la semana, saldo a cobrar y gastos del mes.' },
    { id: 'mis-ordenes', titulo: 'Mis órdenes', ico: '☑', roles: ['Campo'], fase: 2,
      texto: 'Las órdenes que tenés asignadas, para hoy y las próximas.' },
    { id: 'ordenes', titulo: 'Órdenes', ico: '☑', roles: ['Administrador', 'Administrativo'], fase: 2,
      texto: 'Alta, edición, asignación y cambios de estado de las órdenes de servicio.' },
    { id: 'clientes', titulo: 'Clientes', ico: '☺', roles: ['Administrador', 'Administrativo'], fase: 2,
      texto: 'Listado de clientes con su historial de órdenes y cobros.' },
    { id: 'presupuestos', titulo: 'Presupuestos', ico: '$', roles: ['Administrador', 'Administrativo'], fase: 4,
      texto: 'Presupuestos ligados a cada orden, con estado y validez.' },
    { id: 'cobros', titulo: 'Cobros y gastos', ico: '⇄', roles: ['Administrador', 'Administrativo'], fase: 4,
      texto: 'Cobros y gastos con comprobante, y saldo por orden.' },
    { id: 'usuarios', titulo: 'Usuarios', ico: '⚙', roles: ['Administrador'], fase: 4,
      texto: 'Alta de ayudantes, roles y activar o desactivar accesos.' },
  ];

  function seccionesDelRol() {
    return SECCIONES.filter((s) => s.roles.indexOf(estado.usuario.rol) !== -1);
  }

  // ---------------------------------------------------------------- Pantallas
  function mostrar(pantalla) {
    $('pantalla-carga').hidden = pantalla !== 'carga';
    $('pantalla-login').hidden = pantalla !== 'login';
    $('app').hidden = pantalla !== 'app';
  }

  function mostrarCarga(mensaje) {
    $('carga-mensaje').textContent = mensaje || 'Cargando…';
    mostrar('carga');
  }

  function mostrarLogin(error) {
    mostrar('login');
    const caja = $('login-error');
    caja.hidden = !error;
    caja.textContent = error || '';
    prepararBotonGoogle();
  }

  function aviso(texto) {
    const a = $('aviso');
    a.textContent = texto;
    a.hidden = false;
    clearTimeout(aviso._t);
    aviso._t = setTimeout(() => { a.hidden = true; }, 3500);
  }

  // ---------------------------------------------------------------- Servidor
  async function api(accion, datos) {
    let resp;
    try {
      resp = await fetch(API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ accion: accion, datos: datos || {}, token: estado.token }),
      });
    } catch (e) {
      throw Object.assign(new Error('Sin conexión con el servidor. Revisá la señal y probá de nuevo.'), { codigo: 'RED' });
    }
    let r;
    try { r = await resp.json(); } catch (e) {
      throw Object.assign(new Error('El servidor respondió algo inesperado. ¿Está bien la URL en config.js?'), { codigo: 'RESPUESTA' });
    }
    if (!r.ok) {
      const err = Object.assign(new Error(r.error || 'Error'), { codigo: r.codigo });
      if (['SIN_SESION', 'TOKEN_VENCIDO', 'TOKEN_INVALIDO'].indexOf(r.codigo) !== -1) {
        borrarToken();
        mostrarLogin(r.codigo === 'TOKEN_VENCIDO' ? '' : r.error);
      }
      throw err;
    }
    return r.datos;
  }

  async function infoServidor() {
    const resp = await fetch(API_URL, { method: 'GET' });
    return resp.json();
  }

  // ---------------------------------------------------------------- Sesión Google
  function decodificarJwt(token) {
    try {
      const parte = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
      return JSON.parse(decodeURIComponent(escape(atob(parte))));
    } catch (e) { return null; }
  }

  function tokenVigente(token) {
    const p = token && decodificarJwt(token);
    return !!(p && p.exp && p.exp * 1000 > Date.now() + 60 * 1000);
  }

  function guardarToken(token) { estado.token = token; localStorage.setItem(CLAVE_TOKEN, token); }
  function borrarToken() { estado.token = null; localStorage.removeItem(CLAVE_TOKEN); }

  function esperarGoogle() {
    return new Promise((ok, mal) => {
      const inicio = Date.now();
      (function revisar() {
        if (window.google && google.accounts && google.accounts.id) return ok();
        if (Date.now() - inicio > 15000) return mal(new Error('No cargó el inicio de sesión de Google. Revisá la conexión.'));
        setTimeout(revisar, 100);
      })();
    });
  }

  let googleListo = false;
  async function prepararBotonGoogle() {
    try {
      await esperarGoogle();
      if (!googleListo) {
        google.accounts.id.initialize({
          client_id: estado.clientId,
          callback: alIniciarSesion,
          auto_select: true,
          cancel_on_tap_outside: false,
          use_fedcm_for_prompt: true,
        });
        googleListo = true;
      }
      $('boton-google').innerHTML = '';
      google.accounts.id.renderButton($('boton-google'), {
        type: 'standard', theme: 'filled_blue', size: 'large', shape: 'pill', text: 'signin_with', locale: 'es-419',
      });
      google.accounts.id.prompt();
    } catch (e) {
      $('login-error').hidden = false;
      $('login-error').textContent = e.message;
    }
  }

  function alIniciarSesion(respuesta) {
    guardarToken(respuesta.credential);
    entrar();
  }

  function salir() {
    borrarToken();
    estado.usuario = null;
    if (window.google && google.accounts && google.accounts.id) google.accounts.id.disableAutoSelect();
    $('menu-usuario').hidden = true;
    mostrarLogin();
  }

  async function entrar() {
    mostrarCarga('Verificando acceso…');
    try {
      const s = await api('sesion');
      estado.usuario = s.usuario;
      estado.listas = s.listas || {};
      armarApp();
    } catch (e) {
      if (['SIN_SESION', 'TOKEN_VENCIDO', 'TOKEN_INVALIDO'].indexOf(e.codigo) !== -1) return; // ya está en login
      if (e.codigo === 'NO_AUTORIZADO') {
        borrarToken();
        if (window.google && google.accounts && google.accounts.id) google.accounts.id.disableAutoSelect();
      }
      mostrarLogin(e.message);
    }
  }

  // ---------------------------------------------------------------- App
  function armarApp() {
    $('usuario-nombre').textContent = estado.usuario.nombre;
    $('usuario-rol').textContent = estado.usuario.rol;
    const nav = $('navegacion');
    nav.innerHTML = '';
    seccionesDelRol().forEach((s) => {
      const a = document.createElement('a');
      a.href = '#' + s.id;
      a.dataset.id = s.id;
      a.innerHTML = '<span class="ico" aria-hidden="true"></span><span class="txt"></span>';
      a.querySelector('.ico').textContent = s.ico;
      a.querySelector('.txt').textContent = s.titulo;
      nav.appendChild(a);
    });
    mostrar('app');
    irA();
  }

  function irA() {
    if (!estado.usuario) return;
    const secciones = seccionesDelRol();
    const id = location.hash.replace('#', '');
    const s = secciones.find((x) => x.id === id) || secciones[0];
    if ('#' + s.id !== location.hash) history.replaceState(null, '', '#' + s.id);
    document.querySelectorAll('#navegacion a').forEach((a) => a.classList.toggle('activo', a.dataset.id === s.id));
    const c = $('contenido');
    c.innerHTML = '';
    const h = document.createElement('h2');
    h.textContent = s.titulo;
    const t = document.createElement('div');
    t.className = 'tarjeta';
    t.innerHTML = '<h3></h3><p></p><span class="pronto"></span>';
    t.querySelector('h3').textContent = 'Hola, ' + estado.usuario.nombre;
    t.querySelector('p').textContent = s.texto;
    t.querySelector('.pronto').textContent = 'Disponible en la fase ' + s.fase;
    c.append(h, t);
  }

  // ---------------------------------------------------------------- Instalación
  let pedidoInstalar = null;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    pedidoInstalar = e;
    $('boton-instalar').hidden = false;
  });
  window.addEventListener('appinstalled', () => { $('boton-instalar').hidden = true; aviso('App instalada.'); });

  // ---------------------------------------------------------------- Inicio
  async function iniciar() {
    $('boton-menu-usuario').addEventListener('click', (e) => {
      e.stopPropagation();
      $('menu-usuario').hidden = !$('menu-usuario').hidden;
    });
    document.addEventListener('click', () => { $('menu-usuario').hidden = true; });
    $('boton-salir').addEventListener('click', salir);
    $('boton-instalar').addEventListener('click', async () => {
      if (!pedidoInstalar) return;
      pedidoInstalar.prompt();
      await pedidoInstalar.userChoice;
      pedidoInstalar = null;
      $('boton-instalar').hidden = true;
    });
    window.addEventListener('hashchange', irA);

    if ('serviceWorker' in navigator && location.protocol === 'https:') {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    }

    if (!API_URL) {
      mostrarCarga('Falta configurar la dirección del servidor (API_URL en config.js).');
      return;
    }
    mostrarCarga('Conectando…');
    try {
      const info = await infoServidor();
      if (!info.clientId) {
        mostrarCarga('Falta cargar el Client ID en la planilla (menú GP App > 1).');
        return;
      }
      estado.clientId = info.clientId;
    } catch (e) {
      mostrarCarga('No se pudo conectar con el servidor. Revisá la señal o la URL en config.js.');
      return;
    }

    const guardado = localStorage.getItem(CLAVE_TOKEN);
    if (tokenVigente(guardado)) {
      estado.token = guardado;
      entrar();
    } else {
      borrarToken();
      mostrarLogin();
    }
  }

  iniciar();
})();
