# Arreglos únicos en producción

## 2026-11-19 · 28 piezas del export sin campaña (auditoría datos-y-calculos-1)
- Con el sí del usuario. Antes: 28 piezas (ids 1–28), todas con campana_id null, de 27 creadores que están solo en
  la campaña importada venus-pop-up-parque-arauco, con fechas 2026-07-30 a 2026-08-03 (dentro de su período).
- Hecho: update piezas set campana_id='venus-pop-up-parque-arauco' where campana_id is null and id between 1 and 28 → 28 filas.
- Vuelta atrás: update piezas set campana_id=null where id between 1 and 28;
