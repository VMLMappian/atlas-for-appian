# Seguridad y privacidad

Atlas for Appian procesa en el navegador los paquetes que selecciona el usuario. La demo pública no necesita enviar el ZIP a un backend.

## Qué no debe publicarse

- Exportaciones de aplicaciones de clientes o de la empresa.
- Ficheros de personalización, resultados de inspección o pruebas con nombres de entornos reales.
- Dumps SQL, datos personales, secretos, endpoints internos o identificadores contractuales.
- Capturas en las que aparezcan clientes, usuarios, dominios o información de negocio real.

Los ejemplos destinados al repositorio deben ser completamente sintéticos. `.gitignore` excluye ZIP, SQL, informes y fixtures privados como última barrera; no sustituye una revisión humana antes de cada publicación.

## Comprobación previa

Ejecuta:

```bash
npm run release:check
```

El control rechaza ZIP, SQL, dumps, copias y resultados SARIF dentro del repositorio. Después construye la demo y busca rutas locales, claves privadas, secretos evidentes, correos personales y enlaces `file://`. No garantiza por sí solo que una captura o un paquete utilizado durante una sesión sea publicable.

## Notificación responsable

Hasta que exista un canal público de seguridad, comunica una vulnerabilidad directamente al propietario del repositorio y evita incluir datos sensibles en un issue público.
