-- S64 · H-seg 6: cuentas.red solo acepta las cuatro redes del Radar.
--
-- `red` era texto libre: un miembro podía crear por la API una cuenta con `red = '"/><img …>'` y el ícono de la red
-- (`<use href="#l-…">`, ui/redes.js y vistas/creadores.js) la pintaba sin escapar a todo el equipo. El front ya la
-- escapa; la base además deja entrar solo las llaves de RED (ui/redes.js), que son los únicos valores que hay en
-- producción. Una red nueva se agrega acá y en RED a la vez.
alter table public.cuentas
  add constraint cuentas_red_valida check (red in ('INSTA', 'TIK_TOK', 'YOUTUBE', 'TWEET'));

comment on constraint cuentas_red_valida on public.cuentas is
  'S64: solo las redes de RED (ui/redes.js). Una red nueva se agrega acá y allá.';
