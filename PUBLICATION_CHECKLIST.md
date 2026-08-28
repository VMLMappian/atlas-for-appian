# Checklist de publicación

## 1. Propiedad y confidencialidad

- [ ] Confirmar que el código puede publicarse y no pertenece a un cliente o empleador.
- [ ] Revisar que la demo, las capturas y los fixtures sean sintéticos.
- [ ] Confirmar que no hay nombres, dominios, rutas, endpoints ni datos reales.
- [x] Licencia MIT seleccionada por el propietario.
- [ ] Confirmar que el desarrollo se hizo con medios personales y que ningún acuerdo laboral asigna el proyecto a Capgemini.

## 2. Producto

- [ ] Ejecutar `python3 build.py` y `npm run release:check`.
- [ ] Recorrer la demo pública en escritorio y móvil.
- [ ] Importar exclusivamente el paquete de ejemplo sintético.
- [ ] Revisar los textos legales y el uso nominativo de la marca Appian.
- [ ] Etiquetar limitaciones: análisis estático, no validación oficial.

## 3. GitHub

- [ ] Añadir propietario, URL pública y canal de seguridad.
- [ ] Activar GitHub Pages mediante GitHub Actions.
- [ ] Proteger `main` exigiendo que pase el workflow `Quality`.
- [ ] Crear la release `v1.0.0` solo después de cerrar licencia y QA.
- [ ] Añadir una imagen social sin datos reales.

## 4. LinkedIn

- [ ] Grabar la demo con un paquete sintético y zoom legible.
- [ ] Exportar el carrusel a PDF tras añadir nombre y enlace final.
- [ ] Publicar vídeo nativo, no solo un enlace externo.
- [ ] Añadir demo, repositorio o caso de estudio a la sección Destacado.
- [ ] Responder comentarios explicando límites y decisiones de arquitectura.
