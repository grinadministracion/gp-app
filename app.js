/* GP App · Grin Proyectos — pantallas (fase 2: órdenes y clientes) */
(function () {
  'use strict';

  const API_URL = ((window.GP_CONFIG && window.GP_CONFIG.API_URL) || '').trim();
  const CLAVE_TOKEN = 'gp_token';
  const $ = (id) => document.getElementById(id);
  const ADMINS = ['Administrador', 'Administrativo'];

  const estado = { token: null, usuario: null, listas: {}, equipo: [], clientId: null, cache: {} };
  const esAdmin = () => estado.usuario && ADMINS.indexOf(estado.usuario.rol) !== -1;

  // ================================================================ Utilidades

  /** Crea un elemento: h('div', {class: 'x', onclick: fn}, 'texto', otroElemento). El texto nunca se interpreta como HTML. */
  function h(tag, attrs, ...hijos) {
    const el = document.createElement(tag);
    Object.entries(attrs || {}).forEach(([k, v]) => {
      if (v === undefined || v === null || v === false) return;
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'class') el.className = v;
      else if (k === 'value') el.value = v;
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, v);
    });
    hijos.flat().forEach((c) => {
      if (c === undefined || c === null || c === false) return;
      el.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
    });
    return el;
  }

  const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];

  function hoyTexto() {
    const d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  /** '2026-12-15T09:00' → 'lun 15 dic, 09:00' ; '2026-12-15' → '15 dic 2026' */
  function fmtFecha(txt, conDia) {
    if (!txt) return '';
    const m = String(txt).match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/);
    if (!m) return String(txt);
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    let s = (conDia ? DIAS[d.getDay()] + ' ' : '') + Number(m[3]) + ' ' + MESES[Number(m[2]) - 1];
    if (Number(m[1]) !== new Date().getFullYear() || !m[4]) s += ' ' + m[1];
    if (m[4] && !(m[4] === '00' && m[5] === '00')) s += ', ' + m[4] + ':' + m[5];
    return s;
  }

  function fmtMoneda(n) {
    if (n === '' || n === null || n === undefined || isNaN(Number(n))) return '';
    return '$ ' + Number(n).toLocaleString('es-AR', { maximumFractionDigits: 2 });
  }

  const CLASE_ESTADO = {
    'Pedido': 'e-pedido', 'Presupuestada': 'e-presupuestada', 'Agendada': 'e-agendada', 'En ejecución': 'e-ejecucion',
    'Pausada': 'e-pausada', 'Terminada': 'e-terminada', 'Cobrada': 'e-cobrada', 'Anulada': 'e-anulada',
  };
  const badgeEstado = (e) => h('span', { class: 'badge ' + (CLASE_ESTADO[e] || '') }, e || 'Sin estado');

  /** Teléfono argentino a formato de WhatsApp (549 + área + número). */
  function numeroWhatsApp(tel) {
    let d = String(tel || '').replace(/\D/g, '');
    if (!d) return '';
    if (d.startsWith('54')) return d.startsWith('549') ? d : '549' + d.slice(2);
    if (d.startsWith('0')) d = d.slice(1);
    d = d.replace(/^(\d{2,4})15(\d{6,8})$/, '$1$2');
    return '549' + d;
  }

  function botonesContacto(tel, direccion, ubicacion) {
    const cont = h('div', { class: 'acciones-contacto' });
    if (tel) {
      cont.append(
        h('a', { class: 'boton secundario', href: 'tel:' + String(tel).replace(/[^\d+]/g, '') }, '☎ Llamar'),
        h('a', { class: 'boton secundario', href: 'https://wa.me/' + numeroWhatsApp(tel), target: '_blank', rel: 'noopener' }, '✆ WhatsApp')
      );
    }
    const destino = ubicacion || direccion;
    if (destino) {
      cont.append(h('a', {
        class: 'boton secundario', target: '_blank', rel: 'noopener',
        href: 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(destino),
      }, '➤ Cómo llegar'));
    }
    return cont;
  }

  function dato(etiqueta, valor) {
    if (valor === '' || valor === null || valor === undefined) return null;
    return h('div', { class: 'dato' }, h('span', { class: 'dato-etq' }, etiqueta), h('span', { class: 'dato-val' }, valor));
  }

  function aviso(texto, tipo) {
    const a = $('aviso');
    a.textContent = texto;
    a.className = 'aviso' + (tipo ? ' ' + tipo : '');
    a.hidden = false;
    clearTimeout(aviso._t);
    aviso._t = setTimeout(() => { a.hidden = true; }, tipo === 'error' ? 6000 : 3500);
  }

  function ir(ruta) {
    if (location.hash === '#' + ruta) mostrarRuta();
    else location.hash = ruta;
  }

  // ================================================================ Pantallas principales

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

  // ================================================================ Servidor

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

  /** Datos con caché en memoria (se invalida al guardar). */
  async function cargar(clave, accion, datos, forzar) {
    if (!forzar && estado.cache[clave]) return estado.cache[clave];
    const r = await api(accion, datos);
    estado.cache[clave] = r;
    return r;
  }
  const invalidar = (...claves) => claves.forEach((k) => { delete estado.cache[k]; });

  // ================================================================ Sesión Google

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
    estado.cache = {};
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
      estado.equipo = s.equipo || [];
      armarApp();
    } catch (e) {
      if (['SIN_SESION', 'TOKEN_VENCIDO', 'TOKEN_INVALIDO'].indexOf(e.codigo) !== -1) return;
      if (e.codigo === 'NO_AUTORIZADO') {
        borrarToken();
        if (window.google && google.accounts && google.accounts.id) google.accounts.id.disableAutoSelect();
      }
      mostrarLogin(e.message);
    }
  }

  // ================================================================ Menú y rutas

  // Las primeras 4 de cada rol van abajo en el celular; el resto, en "Más".
  const SECCIONES = [
    { id: 'mis-ordenes', titulo: 'Mis órdenes', ico: '☑', roles: ['Campo'] },
    { id: 'ordenes', titulo: 'Órdenes', ico: '☑', roles: ADMINS },
    { id: 'clientes', titulo: 'Clientes', ico: '☺', roles: ADMINS },
    { id: 'presupuestos', titulo: 'Presupuestos', ico: '$', roles: ADMINS, fase: 4,
      texto: 'Presupuestos ligados a cada orden, con estado y validez.' },
    { id: 'cobros', titulo: 'Cobros', ico: '⇄', roles: ADMINS, fase: 4,
      texto: 'Cobros y gastos con comprobante, y saldo por orden.' },
    { id: 'tablero', titulo: 'Tablero', ico: '▦', roles: ADMINS, fase: 4,
      texto: 'Órdenes por estado, agenda de la semana, saldo a cobrar y gastos del mes.' },
    { id: 'usuarios', titulo: 'Usuarios', ico: '⚙', roles: ['Administrador'], fase: 4,
      texto: 'Alta de ayudantes, roles y activar o desactivar accesos.' },
  ];
  const seccionesDelRol = () => SECCIONES.filter((s) => s.roles.indexOf(estado.usuario.rol) !== -1);

  /** Rutas: '#orden/OS-0001' → vista 'orden' con parámetro 'OS-0001'. */
  const VISTAS = {
    'mis-ordenes': () => vistaListaOrdenes(true),
    'ordenes': () => vistaListaOrdenes(false),
    'orden': (id) => vistaOrden(id),
    'orden-nueva': (idCliente) => vistaFormOrden(null, idCliente),
    'orden-editar': (id) => vistaFormOrden(id),
    'clientes': () => vistaListaClientes(),
    'cliente': (id) => vistaCliente(id),
    'cliente-nuevo': () => vistaFormCliente(null),
    'cliente-editar': (id) => vistaFormCliente(id),
  };
  // Vistas que solo ven Administrador y Administrativo.
  const SOLO_ADMIN = ['ordenes', 'orden-nueva', 'orden-editar', 'clientes', 'cliente', 'cliente-nuevo', 'cliente-editar'];

  function armarApp() {
    $('usuario-nombre').textContent = estado.usuario.nombre;
    $('usuario-rol').textContent = estado.usuario.rol;
    const nav = $('navegacion');
    nav.innerHTML = '';
    const secciones = seccionesDelRol();
    const extras = secciones.length > 5 ? secciones.slice(4) : [];
    secciones.forEach((s) => {
      nav.appendChild(h('a', { href: '#' + s.id, 'data-id': s.id, class: extras.indexOf(s) !== -1 ? 'extra' : '' },
        h('span', { class: 'ico', 'aria-hidden': 'true' }, s.ico), h('span', { class: 'txt' }, s.titulo)));
    });
    if (extras.length) {
      const menuMas = h('div', { class: 'menu menu-mas', hidden: true },
        extras.map((s) => h('a', { href: '#' + s.id, onclick: () => { menuMas.hidden = true; } }, s.ico + '  ' + s.titulo)));
      nav.appendChild(h('a', {
        href: '#', class: 'mas', onclick: (e) => { e.preventDefault(); e.stopPropagation(); menuMas.hidden = !menuMas.hidden; },
      }, h('span', { class: 'ico', 'aria-hidden': 'true' }, '⋯'), h('span', { class: 'txt' }, 'Más')));
      nav.appendChild(menuMas);
      document.addEventListener('click', () => { menuMas.hidden = true; });
    }
    mostrar('app');
    mostrarRuta();
  }

  let rutaActual = 0;
  function mostrarRuta() {
    if (!estado.usuario) return;
    const secciones = seccionesDelRol();
    const [nombre, ...resto] = decodeURIComponent(location.hash.replace(/^#/, '')).split('/');
    const param = resto.join('/');
    let vista = VISTAS[nombre];
    const seccion = secciones.find((s) => s.id === nombre);
    if ((!vista && !seccion) || (SOLO_ADMIN.indexOf(nombre) !== -1 && !esAdmin())) {
      history.replaceState(null, '', '#' + secciones[0].id);
      return mostrarRuta();
    }
    // Resaltar la sección del menú
    const raiz = { 'orden': esAdmin() ? 'ordenes' : 'mis-ordenes', 'orden-nueva': 'ordenes', 'orden-editar': 'ordenes',
      'cliente': 'clientes', 'cliente-nuevo': 'clientes', 'cliente-editar': 'clientes' }[nombre] || nombre;
    document.querySelectorAll('#navegacion a[data-id]').forEach((a) => a.classList.toggle('activo', a.dataset.id === raiz));
    const extraActiva = document.querySelector('#navegacion a.extra.activo');
    const mas = document.querySelector('#navegacion a.mas');
    if (mas) mas.classList.toggle('activo', !!extraActiva);

    const c = $('contenido');
    c.innerHTML = '';
    window.scrollTo(0, 0);
    const mia = ++rutaActual;
    const pintar = (...nodos) => { if (mia === rutaActual) { c.innerHTML = ''; c.append(...nodos.filter((n) => n)); } };
    if (!vista) vista = () => vistaPronto(seccion);
    Promise.resolve()
      .then(() => { pintar(h('p', { class: 'cargando' }, 'Cargando…')); return vista(param); })
      .then((nodos) => { if (nodos) pintar(...[].concat(nodos)); })
      .catch((e) => {
        if (['SIN_SESION', 'TOKEN_VENCIDO', 'TOKEN_INVALIDO'].indexOf(e.codigo) !== -1) return;
        pintar(h('div', { class: 'tarjeta error' }, h('h3', {}, 'No se pudo cargar'), h('p', {}, e.message),
          h('button', { class: 'boton', onclick: () => { estado.cache = {}; mostrarRuta(); } }, 'Reintentar')));
      });
  }

  function vistaPronto(s) {
    return [h('h2', {}, s.titulo), h('div', { class: 'tarjeta' }, h('p', {}, s.texto), h('span', { class: 'pronto' }, 'Disponible en la fase ' + s.fase))];
  }

  function encabezado(titulo, ...acciones) {
    return h('div', { class: 'encabezado' }, h('h2', {}, titulo), h('div', { class: 'encabezado-acciones' }, acciones));
  }

  function volver(ruta, texto) {
    return h('a', { class: 'volver', href: '#' + ruta }, '‹ ' + (texto || 'Volver'));
  }

  // ================================================================ Órdenes: listado

  const ESTADOS_CERRADOS = ['Cobrada', 'Anulada'];

  async function vistaListaOrdenes(modoCampo, forzar) {
    const ordenes = await cargar('ordenes', 'listarOrdenes', {}, forzar);
    const titulo = modoCampo ? 'Mis órdenes' : 'Órdenes';
    const filtros = estado.filtrosOrdenes || (estado.filtrosOrdenes = { texto: '', estado: 'Activas', asignado: '' });
    const lista = h('div', { class: 'lista' });

    const actualizar = h('button', { class: 'boton secundario chico', onclick: () => { invalidar('ordenes'); mostrarRuta(); } }, '↻ Actualizar');
    const nueva = esAdmin() ? h('a', { class: 'boton', href: '#orden-nueva' }, '+ Nueva orden') : null;

    if (modoCampo) {
      pintarOrdenesCampo(lista, ordenes);
      return [encabezado(titulo, actualizar), lista];
    }

    const buscar = h('input', { type: 'search', placeholder: 'Buscar por cliente, título, número o dirección', value: filtros.texto,
      oninput: (e) => { filtros.texto = e.target.value; pintar(); } });
    const opcionesEstado = ['Activas', 'Todas'].concat(estado.listas.EstadoOS || []);
    const selEstado = h('select', { onchange: (e) => { filtros.estado = e.target.value; pintar(); } },
      opcionesEstado.map((o) => h('option', { value: o, selected: o === filtros.estado }, o)));
    const selAsignado = h('select', { onchange: (e) => { filtros.asignado = e.target.value; pintar(); } },
      h('option', { value: '' }, 'Todo el equipo'),
      h('option', { value: '-', selected: filtros.asignado === '-' }, 'Sin asignar'),
      estado.equipo.map((u) => h('option', { value: u.email, selected: u.email === filtros.asignado }, u.nombre)));
    const contador = h('p', { class: 'contador' });

    function pintar() {
      const t = filtros.texto.trim().toLowerCase();
      const filtradas = ordenes.filter((o) => {
        if (filtros.estado === 'Activas' && ESTADOS_CERRADOS.indexOf(o.Estado) !== -1) return false;
        if (filtros.estado !== 'Activas' && filtros.estado !== 'Todas' && o.Estado !== filtros.estado) return false;
        if (filtros.asignado === '-' && o.Asignado_a) return false;
        if (filtros.asignado && filtros.asignado !== '-' && String(o.Asignado_a).toLowerCase() !== filtros.asignado) return false;
        if (t) {
          const texto = [o.ID_Orden, o.Titulo, o.Cliente_nombre, o.Direccion_obra, o.Descripcion, o.Rubro].join(' ').toLowerCase();
          if (texto.indexOf(t) === -1) return false;
        }
        return true;
      });
      lista.innerHTML = '';
      contador.textContent = filtradas.length + (filtradas.length === 1 ? ' orden' : ' órdenes');
      if (!filtradas.length) lista.append(h('p', { class: 'vacio' }, 'No hay órdenes con estos filtros.'));
      filtradas.forEach((o) => lista.append(tarjetaOrden(o)));
    }
    pintar();
    return [encabezado(titulo, actualizar, nueva), h('div', { class: 'filtros' }, buscar, selEstado, selAsignado), contador, lista];
  }

  function pintarOrdenesCampo(lista, ordenes) {
    const hoy = hoyTexto();
    const grupos = [
      { titulo: 'En curso', f: (o) => o.Estado === 'En ejecución' || o.Estado === 'Pausada' },
      { titulo: 'Hoy', f: (o) => o.Estado === 'Agendada' && String(o.Fecha_programada).slice(0, 10) <= hoy && o.Fecha_programada },
      { titulo: 'Próximas', f: (o) => o.Estado === 'Agendada' && String(o.Fecha_programada).slice(0, 10) > hoy },
      { titulo: 'Sin fecha', f: (o) => ['Agendada', 'Pedido', 'Presupuestada'].indexOf(o.Estado) !== -1 && !o.Fecha_programada },
      { titulo: 'Terminadas', f: (o) => o.Estado === 'Terminada' || o.Estado === 'Cobrada', max: 10 },
    ];
    let usadas = new Set();
    grupos.forEach((g) => {
      let items = ordenes.filter((o) => !usadas.has(o.ID_Orden) && g.f(o));
      items.forEach((o) => usadas.add(o.ID_Orden));
      if (g.titulo !== 'Terminadas') items.sort((a, b) => String(a.Fecha_programada).localeCompare(String(b.Fecha_programada)));
      if (g.max) items = items.slice(0, g.max);
      if (!items.length) return;
      lista.append(h('h3', { class: 'grupo' }, g.titulo + ' (' + items.length + ')'));
      items.forEach((o) => lista.append(tarjetaOrden(o)));
    });
    if (!usadas.size) lista.append(h('p', { class: 'vacio' }, 'No tenés órdenes asignadas.'));
  }

  function tarjetaOrden(o) {
    return h('a', { class: 'tarjeta tarjeta-orden', href: '#orden/' + o.ID_Orden },
      h('div', { class: 'fila-sup' }, h('span', { class: 'id' }, o.ID_Orden), badgeEstado(o.Estado),
        o.Prioridad === 'Urgente' || o.Prioridad === 'Alta' ? h('span', { class: 'badge prioridad' }, o.Prioridad) : null),
      h('h3', {}, o.Titulo || '(sin título)'),
      h('p', {}, o.Cliente_nombre, o.Direccion_obra ? ' · ' + o.Direccion_obra : ''),
      h('div', { class: 'fila-inf' },
        o.Fecha_programada ? h('span', {}, '🗓 ' + fmtFecha(o.Fecha_programada, true)) : null,
        esAdmin() && o.Asignado_nombre ? h('span', {}, '👤 ' + o.Asignado_nombre) : null,
        esAdmin() && o.Monto_acordado !== '' && o.Monto_acordado !== undefined ? h('span', { class: 'monto' }, fmtMoneda(o.Monto_acordado)) : null));
  }

  // ================================================================ Órdenes: detalle

  const ESTADOS_CAMPO = { 'Agendada': ['En ejecución'], 'En ejecución': ['Pausada', 'Terminada'], 'Pausada': ['En ejecución'] };
  const TEXTO_ACCION = { 'En ejecución': '▶ Iniciar', 'Pausada': '❚❚ Pausar', 'Terminada': '✓ Terminar' };
  const SIGUIENTE_ADMIN = { 'Pedido': ['Presupuestada', 'Agendada'], 'Presupuestada': ['Agendada'], 'Agendada': ['En ejecución'],
    'En ejecución': ['Pausada', 'Terminada'], 'Pausada': ['En ejecución'], 'Terminada': ['Cobrada'] };

  async function vistaOrden(id) {
    const o = await api('detalleOrden', { id: id });
    const botonesEstado = h('div', { class: 'acciones-estado' });
    const proximos = esAdmin() ? (SIGUIENTE_ADMIN[o.Estado] || []) : (ESTADOS_CAMPO[o.Estado] || []);
    proximos.forEach((e) => {
      const txt = e === 'En ejecución' && o.Estado === 'Pausada' ? '▶ Reanudar' : (TEXTO_ACCION[e] || '→ ' + e);
      botonesEstado.append(h('button', { class: 'boton' + (e === 'Pausada' ? ' secundario' : ''), onclick: (ev) => cambiarEstado(o, e, ev.target) }, txt));
    });
    if (esAdmin()) {
      const otros = (estado.listas.EstadoOS || []).filter((e) => e !== o.Estado && proximos.indexOf(e) === -1 &&
        (e !== 'Anulada' || estado.usuario.rol === 'Administrador'));
      botonesEstado.append(h('select', {
        class: 'sel-estado', onchange: (ev) => { if (ev.target.value) cambiarEstado(o, ev.target.value, ev.target); },
      }, h('option', { value: '' }, 'Otro estado…'), otros.map((e) => h('option', { value: e }, e))));
    }

    const cab = h('div', { class: 'detalle-cab' },
      h('div', { class: 'fila-sup' }, h('span', { class: 'id' }, o.ID_Orden), badgeEstado(o.Estado),
        o.Prioridad === 'Alta' || o.Prioridad === 'Urgente' ? h('span', { class: 'badge prioridad' }, 'Prioridad ' + o.Prioridad.toLowerCase()) : null),
      h('h2', {}, o.Titulo || '(sin título)'),
      esAdmin() ? h('a', { class: 'boton secundario chico editar', href: '#orden-editar/' + o.ID_Orden }, '✎ Editar') : null);

    const cliente = h('div', { class: 'tarjeta' },
      h('h3', {}, esAdmin() ? h('a', { href: '#cliente/' + o.ID_Cliente }, o.Cliente_nombre || o.ID_Cliente) : (o.Cliente_nombre || 'Cliente')),
      dato('Dirección de la obra', o.Direccion_obra || o.Cliente_direccion),
      dato('Teléfono', o.Cliente_telefono),
      botonesContacto(o.Cliente_telefono, o.Direccion_obra || o.Cliente_direccion, o.Ubicacion));

    const trabajo = h('div', { class: 'tarjeta' },
      h('h3', {}, 'Trabajo'),
      dato('Rubro', o.Rubro),
      dato('Descripción', o.Descripcion),
      dato('Programada', o.Fecha_programada ? fmtFecha(o.Fecha_programada, true) + (o.Evento_calendario ? '  · 📅 en Google Calendar' : '') : ''),
      dato('Asignada a', o.Asignado_nombre || (esAdmin() ? 'Sin asignar' : '')),
      dato('Inicio', fmtFecha(o.Fecha_inicio, true)),
      dato('Fin', fmtFecha(o.Fecha_fin, true)),
      dato('Notas', o.Notas));

    const admin = esAdmin() ? h('div', { class: 'tarjeta' },
      h('h3', {}, 'Administración'),
      dato('Monto acordado', fmtMoneda(o.Monto_acordado) || 'Sin definir'),
      dato('Notas internas', o.Notas_internas),
      dato('Alta', fmtFecha(o.Fecha_alta) + (o.Creado_por ? ' · ' + o.Creado_por : ''))) : null;

    const proximamente = h('div', { class: 'tarjeta suave' },
      h('p', {}, 'Tareas, fotos, partes de trabajo, materiales y firma del cliente'), h('span', { class: 'pronto' }, 'Disponible en la fase 3'));

    return [volver(esAdmin() ? 'ordenes' : 'mis-ordenes'), cab, botonesEstado, cliente, trabajo, admin, proximamente];
  }

  async function cambiarEstado(o, nuevo, control) {
    const confirmar = { 'Terminada': '¿Marcar la orden como terminada?', 'Anulada': '¿Anular esta orden? Deja de aparecer para el equipo de campo.',
      'Cobrada': '¿Marcar la orden como cobrada?' }[nuevo];
    if (confirmar && !window.confirm(confirmar)) { if (control.tagName === 'SELECT') control.value = ''; return; }
    control.disabled = true;
    try {
      const r = await api('cambiarEstado', { id: o.ID_Orden, estado: nuevo });
      invalidar('ordenes');
      if (o.ID_Cliente) invalidar('cliente:' + o.ID_Cliente);
      aviso(r.aviso || 'Orden ' + o.ID_Orden + ': ' + nuevo, r.aviso ? 'error' : '');
      mostrarRuta();
    } catch (e) {
      control.disabled = false;
      if (control.tagName === 'SELECT') control.value = '';
      aviso(e.message, 'error');
    }
  }

  // ================================================================ Formularios

  function campo(etiqueta, control, ayuda) {
    return h('label', { class: 'campo' }, h('span', { class: 'etq' }, etiqueta), control, ayuda ? h('small', {}, ayuda) : null);
  }

  function selectLista(nombre, lista, valor, vacio) {
    const opciones = (lista || []).slice();
    if (valor && opciones.indexOf(valor) === -1) opciones.unshift(valor);
    return h('select', { name: nombre },
      vacio !== false ? h('option', { value: '' }, vacio || '—') : null,
      opciones.map((o) => h('option', { value: o, selected: o === valor }, o)));
  }

  function leerFormulario(form) {
    const datos = {};
    Array.from(form.elements).forEach((el) => { if (el.name && !el.disabled) datos[el.name] = el.value; });
    return datos;
  }

  async function enviar(form, boton, fn) {
    boton.disabled = true;
    const texto = boton.textContent;
    boton.textContent = 'Guardando…';
    try {
      await fn();
    } catch (e) {
      aviso(e.message, 'error');
      boton.disabled = false;
      boton.textContent = texto;
    }
  }

  // ================================================================ Órdenes: alta y edición

  async function vistaFormOrden(id, idClienteInicial) {
    const [clientes, o] = await Promise.all([
      cargar('clientes', 'listarClientes'),
      id ? api('detalleOrden', { id: id }) : Promise.resolve({}),
    ]);
    const L = estado.listas;
    const idCliente = o.ID_Cliente || idClienteInicial || '';

    const nuevoCli = h('div', { class: 'subform', hidden: true },
      campo('Nombre del cliente *', h('input', { 'data-nc': 'Nombre', autocomplete: 'off' })),
      campo('Teléfono', h('input', { 'data-nc': 'Telefono', type: 'tel' })),
      campo('Dirección', h('input', { 'data-nc': 'Direccion' })),
      campo('Localidad', h('input', { 'data-nc': 'Localidad' })));
    const selCliente = h('select', {
      name: 'ID_Cliente', required: true,
      onchange: (e) => { nuevoCli.hidden = e.target.value !== '__nuevo'; },
    },
    h('option', { value: '' }, 'Elegí un cliente…'),
    h('option', { value: '__nuevo' }, '+ Cliente nuevo'),
    clientes.map((c) => h('option', { value: c.ID_Cliente, selected: c.ID_Cliente === idCliente },
      c.Nombre + (c.Localidad ? ' · ' + c.Localidad : ''))));

    const selAsignado = h('select', { name: 'Asignado_a' },
      h('option', { value: '' }, 'Sin asignar'),
      estado.equipo.map((u) => h('option', { value: u.email, selected: String(o.Asignado_a || '').toLowerCase() === u.email },
        u.nombre + ' (' + u.rol + ')')));

    const estados = (L.EstadoOS || []).filter((e) => e !== 'Anulada' || estado.usuario.rol === 'Administrador' || o.Estado === 'Anulada');
    const boton = h('button', { class: 'boton', type: 'submit' }, id ? 'Guardar cambios' : 'Crear orden');

    const form = h('form', { class: 'formulario', onsubmit: (e) => {
      e.preventDefault();
      const datos = leerFormulario(form);
      if (datos.ID_Cliente === '__nuevo') {
        delete datos.ID_Cliente;
        datos.nuevoCliente = {};
        nuevoCli.querySelectorAll('[data-nc]').forEach((el) => { datos.nuevoCliente[el.dataset.nc] = el.value; });
        if (!datos.nuevoCliente.Nombre.trim()) return aviso('Falta el nombre del cliente nuevo.', 'error');
      }
      if (id) datos.ID_Orden = id;
      datos._appUrl = location.origin + location.pathname;
      enviar(form, boton, async () => {
        const r = await api('guardarOrden', datos);
        invalidar('ordenes', 'clientes', 'cliente:' + r.ID_Cliente);
        if (o.ID_Cliente) invalidar('cliente:' + o.ID_Cliente);
        aviso(r.aviso || (id ? 'Cambios guardados.' : 'Orden ' + r.ID_Orden + ' creada.') +
          (r.Evento_calendario ? ' Agendada en Google Calendar.' : ''), r.aviso ? 'error' : '');
        ir('orden/' + r.ID_Orden);
      });
    } },
    h('fieldset', {}, h('legend', {}, 'Cliente y trabajo'),
      campo('Cliente *', selCliente), nuevoCli,
      campo('Título *', h('input', { name: 'Titulo', required: true, value: o.Titulo || '', placeholder: 'Ej.: Bajo mesada cocina' })),
      campo('Rubro', selectLista('Rubro', L.Rubro, o.Rubro)),
      campo('Descripción', h('textarea', { name: 'Descripcion', rows: 3 }, o.Descripcion || '')),
      campo('Dirección de la obra', h('input', { name: 'Direccion_obra', value: o.Direccion_obra || '' }), 'Si la dejás vacía, se usa la dirección del cliente.')),
    h('fieldset', {}, h('legend', {}, 'Agenda'),
      campo('Estado', selectLista('Estado', estados, o.Estado || 'Pedido', false)),
      campo('Asignada a', selAsignado),
      campo('Fecha y hora programada', h('input', { name: 'Fecha_programada', type: 'datetime-local', value: o.Fecha_programada || '' })),
      campo('Prioridad', selectLista('Prioridad', L.Prioridad, o.Prioridad || 'Media', false))),
    h('fieldset', {}, h('legend', {}, 'Administración (no lo ve el equipo de campo)'),
      campo('Monto acordado ($)', h('input', { name: 'Monto_acordado', type: 'number', min: 0, step: '0.01', inputmode: 'decimal', value: o.Monto_acordado === undefined ? '' : o.Monto_acordado })),
      campo('Notas internas', h('textarea', { name: 'Notas_internas', rows: 2 }, o.Notas_internas || ''))),
    h('fieldset', {}, h('legend', {}, 'Notas para el equipo'),
      campo('Notas', h('textarea', { name: 'Notas', rows: 2 }, o.Notas || ''))),
    h('div', { class: 'form-acciones' }, boton, h('a', { class: 'boton secundario', href: id ? '#orden/' + id : '#ordenes' }, 'Cancelar')));

    return [volver(id ? 'orden/' + id : 'ordenes'), h('h2', {}, id ? 'Editar ' + id : 'Nueva orden'), form];
  }

  // ================================================================ Clientes

  async function vistaListaClientes() {
    const clientes = await cargar('clientes', 'listarClientes');
    const lista = h('div', { class: 'lista' });
    const contador = h('p', { class: 'contador' });
    const buscar = h('input', { type: 'search', placeholder: 'Buscar por nombre, teléfono, dirección o CUIT', value: estado.filtroClientes || '',
      oninput: (e) => { estado.filtroClientes = e.target.value; pintar(); } });
    function pintar() {
      const t = (estado.filtroClientes || '').trim().toLowerCase();
      const fil = clientes.filter((c) => !t || [c.ID_Cliente, c.Nombre, c.Telefono, c.Direccion, c.Localidad, c.CUIT_DNI, c.Email]
        .join(' ').toLowerCase().indexOf(t) !== -1);
      lista.innerHTML = '';
      contador.textContent = fil.length + (fil.length === 1 ? ' cliente' : ' clientes');
      if (!fil.length) lista.append(h('p', { class: 'vacio' }, 'No hay clientes con esa búsqueda.'));
      fil.forEach((c) => lista.append(h('a', { class: 'tarjeta', href: '#cliente/' + c.ID_Cliente },
        h('div', { class: 'fila-sup' }, h('span', { class: 'id' }, c.ID_Cliente), c.Tipo ? h('span', { class: 'badge' }, c.Tipo) : null),
        h('h3', {}, c.Nombre),
        h('p', {}, [c.Telefono, [c.Direccion, c.Localidad].filter(Boolean).join(', ')].filter(Boolean).join(' · ')))));
    }
    pintar();
    const actualizar = h('button', { class: 'boton secundario chico', onclick: () => { invalidar('clientes'); mostrarRuta(); } }, '↻ Actualizar');
    return [encabezado('Clientes', actualizar, h('a', { class: 'boton', href: '#cliente-nuevo' }, '+ Nuevo cliente')),
      h('div', { class: 'filtros' }, buscar), contador, lista];
  }

  async function vistaCliente(id) {
    const r = await cargar('cliente:' + id, 'detalleCliente', { id: id });
    const c = r.cliente;
    const dir = [c.Direccion, c.Localidad].filter(Boolean).join(', ');
    const ordenes = h('div', { class: 'lista' });
    if (!r.ordenes.length) ordenes.append(h('p', { class: 'vacio' }, 'Todavía no tiene órdenes.'));
    r.ordenes.forEach((o) => ordenes.append(h('a', { class: 'tarjeta tarjeta-orden', href: '#orden/' + o.ID_Orden },
      h('div', { class: 'fila-sup' }, h('span', { class: 'id' }, o.ID_Orden), badgeEstado(o.Estado)),
      h('h3', {}, o.Titulo),
      h('div', { class: 'fila-inf' },
        h('span', {}, '🗓 ' + fmtFecha(o.Fecha_programada || o.Fecha_alta)),
        o.Monto_acordado !== '' ? h('span', { class: 'monto' }, fmtMoneda(o.Monto_acordado)) : null))));
    const total = r.ordenes.filter((o) => o.Estado !== 'Anulada').reduce((s, o) => s + (Number(o.Monto_acordado) || 0), 0);
    return [
      volver('clientes'),
      h('div', { class: 'detalle-cab' },
        h('div', { class: 'fila-sup' }, h('span', { class: 'id' }, c.ID_Cliente), c.Tipo ? h('span', { class: 'badge' }, c.Tipo) : null),
        h('h2', {}, c.Nombre),
        h('a', { class: 'boton secundario chico editar', href: '#cliente-editar/' + c.ID_Cliente }, '✎ Editar')),
      h('div', { class: 'tarjeta' },
        dato('Teléfono', c.Telefono), dato('Email', c.Email), dato('Dirección', dir),
        dato('CUIT / DNI', c.CUIT_DNI), dato('Condición IVA', c.Condicion_IVA), dato('Cliente desde', fmtFecha(c.Fecha_alta)),
        dato('Notas', c.Notas),
        botonesContacto(c.Telefono, dir, c.Ubicacion)),
      encabezado('Órdenes (' + r.ordenes.length + ')', h('a', { class: 'boton', href: '#orden-nueva/' + c.ID_Cliente }, '+ Nueva orden')),
      total ? h('p', { class: 'contador' }, 'Total acordado (sin anuladas): ' + fmtMoneda(total)) : null,
      ordenes,
    ];
  }

  async function vistaFormCliente(id) {
    const c = id ? (await cargar('cliente:' + id, 'detalleCliente', { id: id })).cliente : {};
    const L = estado.listas;
    const boton = h('button', { class: 'boton', type: 'submit' }, id ? 'Guardar cambios' : 'Crear cliente');
    const form = h('form', { class: 'formulario', onsubmit: (e) => {
      e.preventDefault();
      const datos = leerFormulario(form);
      if (id) datos.ID_Cliente = id;
      enviar(form, boton, async () => {
        const r = await api('guardarCliente', datos);
        invalidar('clientes', 'cliente:' + r.ID_Cliente, 'ordenes');
        aviso(id ? 'Cambios guardados.' : 'Cliente ' + r.ID_Cliente + ' creado.');
        ir('cliente/' + r.ID_Cliente);
      });
    } },
    h('fieldset', {}, h('legend', {}, 'Datos del cliente'),
      campo('Nombre o razón social *', h('input', { name: 'Nombre', required: true, value: c.Nombre || '' })),
      campo('Tipo', selectLista('Tipo', L.TipoCliente, c.Tipo)),
      campo('Teléfono', h('input', { name: 'Telefono', type: 'tel', value: c.Telefono || '', placeholder: 'Ej.: 11 5555-0000' })),
      campo('Email', h('input', { name: 'Email', type: 'email', value: c.Email || '' })),
      campo('Dirección', h('input', { name: 'Direccion', value: c.Direccion || '' })),
      campo('Localidad', h('input', { name: 'Localidad', value: c.Localidad || '' }))),
    h('fieldset', {}, h('legend', {}, 'Facturación'),
      campo('CUIT / DNI', h('input', { name: 'CUIT_DNI', value: c.CUIT_DNI || '' })),
      campo('Condición frente al IVA', selectLista('Condicion_IVA', L.CondIVA, c.Condicion_IVA))),
    h('fieldset', {}, h('legend', {}, 'Otros'),
      campo('Notas', h('textarea', { name: 'Notas', rows: 3 }, c.Notas || ''))),
    h('div', { class: 'form-acciones' }, boton, h('a', { class: 'boton secundario', href: id ? '#cliente/' + id : '#clientes' }, 'Cancelar')));
    return [volver(id ? 'cliente/' + id : 'clientes'), h('h2', {}, id ? 'Editar cliente' : 'Nuevo cliente'), form];
  }

  // ================================================================ Instalación

  let pedidoInstalar = null;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    pedidoInstalar = e;
    $('boton-instalar').hidden = false;
  });
  window.addEventListener('appinstalled', () => { $('boton-instalar').hidden = true; aviso('App instalada.'); });

  // ================================================================ Inicio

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
    window.addEventListener('hashchange', mostrarRuta);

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
