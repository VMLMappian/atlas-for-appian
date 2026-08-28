# Atlas for Appian

> **Proyecto independiente de portfolio.** No está afiliado, respaldado ni mantenido por Appian Corporation. Appian es una marca de Appian Corporation. La herramienta analiza copias locales de paquetes exportados y no sustituye Appian Designer, Inspect Package ni la validación en un entorno destino.

Dos herramientas web locales para el trabajo diario con Appian:

- **Atlas for Appian** (`appian-architecture.html`): importa un ZIP exportado de Appian, inventaría objetos, recorre dependencias, genera diagramas y documentación, audita riesgos y compara versiones.
- **Process Builder** (`index.html`): describe un proceso en lenguaje natural y genera inputs, nodos, roles, conexiones, diagramas y material de montaje para Appian Designer.

Ambas comparten el contexto de la aplicación y funcionan sin instalar dependencias. Desde Atlas puedes abrir un Process Model como base editable en Process Builder; también puedes importar el mismo ZIP directamente desde Builder.

## Demo pública y portfolio

La portada de portfolio presenta Atlas como producto y enlaza las dos herramientas. Para construir exactamente el sitio que se publica:

```bash
python3 build.py
npm run release:check
```

El resultado queda en `dist/`: portada, Atlas y Process Builder con rutas preparadas para GitHub Pages. Los workflows de GitHub ejecutan las pruebas, reconstruyen el sitio y revisan señales sensibles antes de desplegarlo.

La publicación utiliza licencia MIT y debe contener únicamente datos sintéticos. Antes de cada release hay que confirmar que no se ha incorporado ningún ZIP, captura, dump o metadato de cliente. Consulta `PUBLICATION_CHECKLIST.md`, `SECURITY.md` y los materiales de `portfolio/`.

El proyecto está dirigido por **Víctor Manuel López Martín** y se ha desarrollado con uso intensivo de OpenAI Codex. La dirección del producto, los requisitos, las decisiones de arquitectura, la revisión funcional y la aceptación de cada iteración corresponden al autor. El detalle se recoge en `AI_ASSISTED_DEVELOPMENT.md`.

## Atlas for Appian

1. Abre `appian-architecture.html` y carga un ZIP exportado desde Appian Designer.
2. La pantalla de **Resumen** ofrece tres tareas claras: entender y buscar objetos, revisar posibles problemas o crear documentación.
3. En **Explorar objetos**, combina una búsqueda única con el selector de tipo; al elegir un resultado se abre su ficha interpretada y, cuando aplica, su diagrama.
4. En la ficha de un **Process Model**, pulsa **«Abrir como base editable en Process Builder»** para conservar su nombre, variables, nodos y conexiones. El menú **Más** permite entrar sin seleccionar un proceso, manteniendo igualmente los objetos de la aplicación como contexto.

El análisis y la descompresión son locales. Atlas no carga scripts, fuentes ni datos desde terceros. Los paquetes no se guardan de forma persistente salvo que el usuario active expresamente **«Conservar este paquete al cerrar la app»**. La demo solo se carga cuando el usuario la elige. Se aplican límites de tamaño, número de entradas y volumen descomprimido para rechazar ZIPs anómalos.

La auditoría es una ayuda estática y no sustituye **Inspect Package** de Appian. El checklist recuerda validar el import customization file, la cobertura de pruebas de Expression Rules, la seguridad y los precedentes en Appian.

Atlas distingue entre referencias internas, **dependencias externas probables** y precedentes todavía sin propietaria. Una referencia ausente del ZIP con un prefijo diferente —por ejemplo `UTIL`, `ARCH` o `COMMON`— se agrupa como posible dependencia de una aplicación de arquitectura, en lugar de marcarse automáticamente como error. En el Centro de hallazgos se puede indicar el nombre real de la aplicación propietaria; esa información pasa también a la documentación técnica y al resumen exportado. Los tipos nativos de Appian no se contabilizan como dependencias externas y la validación definitiva de precedentes sigue correspondiendo a Inspect Package.

### Fichas interpretadas de objetos

Al seleccionar un objeto, Atlas prioriza la información útil frente al XML exportado. Las constantes muestran finalidad, tipo, contenido y dependencia del entorno; los valores que pueden ser credenciales se enmascaran. Las Web APIs muestran método, endpoint, parámetros de query/header/body, campos de respuesta, status, seguridad y la expresión ejecutada. Las AI Skills muestran tipo, modelo, modo, capacidades, campos esperados y el prompt completo. Record Types, CDTs, Process Models, Sites, grupos, aplicaciones e integraciones presentan sus metadatos relevantes. El código SAIL se abre directamente en Expression Rules, interfaces y Web APIs; para el resto, la definición original queda plegada como consulta avanzada.

### Centros de análisis para desarrollo y despliegue

El menú **Más** y los accesos del resumen reúnen análisis orientados a decisiones, no simples listados:

- **Preparar despliegue**: combina estructura del paquete, precedentes, Inspect Package, TestRunResult, configuración ambiental, plugins, scripts de base de datos, aplicaciones compartidas y resiliencia de procesos. Cada control indica evidencia y siguiente acción.
- **Calidad y pruebas**: interpreta los casos `RuleTestConfig` del ZIP, descarta contenedores vacíos y crea un plan de regresión priorizado por consumidores, ramas, cambios y fallos. El `TestRunResult` permite separar casos configurados de pruebas realmente ejecutadas. El plan se exporta a CSV o HTML.
- **Rendimiento semántico**: entiende argumentos de `a!queryRecordType` y `a!refreshVariable`; detecta consultas amplias o ilimitadas, consultas dentro de bucles, recuentos innecesarios, repetición sobre el mismo Record Type y refrescos permanentes con evidencia por objeto.
- **Resiliencia de procesos**: clasifica nodos por su función, distingue flujos normales y de excepción y revisa puntos externos, timeouts, SLA de tareas, rutas muertas y finales alcanzables. Los finales se sitúan en el extremo derecho del diagrama.
- **Configuración por entorno**: muestra solo señales ambientales relevantes, separa conectividad, identidad, documentos e identificadores, enmascara secretos y URLs y genera una plantilla ICF sin copiar valores reales.
- **Base de datos MariaDB**: reconstruye un DDL inicial idempotente desde Record Types y CDTs, propone el orden padre → hijo y permite decidir para cada tabla si se despliega solo su estructura o también sus datos. El selector general funciona como atajo, pero los catálogos y semillas pueden configurarse individualmente sin copiar las filas de tablas transaccionales. Al importar SQL o un dump reconoce triggers, vistas, procedimientos, funciones y eventos; además detecta `CREATE`, `ALTER`, índices e inserciones que pueden fallar o duplicar datos al repetirse. Un inventario de solo lectura consulta restricciones e índices en `INFORMATION_SCHEMA` sin afirmar que lo ausente del ZIP no exista.

El centro de base de datos también genera un ZIP extractor para phpMyAdmin. La variante Database Editor crea una rutina auxiliar sin `DEFINER`, ejecuta `SHOW CREATE` sobre las tablas, vistas y triggers relacionados y elimina la rutina; la variante Database Viewer funciona en modo de solo lectura y devuelve los comandos adicionales necesarios. Al volver a añadir las definiciones o un dump, Atlas puede producir un ZIP de despliegue normalizado: elimina `DEFINER`, ordena tablas, convierte operaciones conocidas en idempotentes y omite destrucciones, objetos ajenos a la selección y cambios sin precondiciones. El informe adjunto conserva todo lo que requiere decisión manual.
- **Objetos sin uso**: no confunde “sin consumidor visible” con “eliminable”. Separa puntos de entrada, objetos compartidos, evidencia insuficiente y candidatos con señales explícitas de obsolescencia; siempre propone una retirada gradual y recuperable.
- **Contratos de API**: reconstruye método, ruta real, entradas, body, respuestas, autenticación, Connected System, cabeceras, timeout, errores y consumidores de Web APIs e integraciones. Exporta una colección Postman segura y documentación Markdown.
- **Asistente de migración**: para una versión destino, separa posibles bloqueos de revisiones y enlaza cada construcción heredada con sus consumidores y una acción de regresión. Es una ayuda previa; la compatibilidad definitiva se confirma con documentación oficial, plugins e Inspect Package.

### Doc Studio

El botón **Documentar** abre un espacio de documentación trazable con cuatro perfiles:

- **Técnica**: arquitectura, Expression Rules agrupadas por responsabilidad, constantes clasificadas por finalidad, objetos críticos por impacto, modelo de datos, Process Models, integraciones, seguridad observable, despliegue y calidad.
- **Funcional**: personas candidatas, capacidades inferidas, historias confirmadas, procesos, reglas de negocio candidatas, pantallas, glosario de datos y matriz de trazabilidad.
- **Operación**: diagnóstico, puntos críticos y comprobaciones posteriores al despliegue sin presuponer que el paquete pertenece a producción.
- **Completa**: reúne los tres documentos anteriores.

Los datos se clasifican como **Verificados** (proceden del paquete), **Declarados** (introducidos por el usuario), **Inferidos** o **Pendientes**. El formulario permite indicar aplicación, versión, entorno, responsables, objetivo, alcance, personas, KPI, SLA, sistemas externos y restricciones. También admite historias exportadas de Appian Composer en CSV o requisitos en `.txt`/`.md`.

La documentación no vuelca una lista de cientos de objetos. Las Expression Rules se resumen por responsabilidades como consulta de datos, validación, cálculo, seguridad, integración u orquestación; las constantes se agrupan en referencias de procesos y tareas, grupos, documentos, datos, endpoints, flags y parámetros. Los Record Types se presentan como entidades: finalidad, campos con nombre funcional y técnico, tipo Appian, relaciones y consumidores. Las referencias internas con UUID se resuelven para el análisis, pero no se imprimen. El inventario exhaustivo permanece en Atlas, separado del documento, y los valores de las constantes no se publican.

Doc Studio no deduce la versión a partir del prefijo ni el entorno a partir del nombre del paquete. La información funcional inferida y los permisos efectivos siempre quedan marcados para revisión. Si se activa **Recordar este paquete**, el contexto y las historias también se conservan en el almacenamiento local opcional.

### Automatización en CI

Atlas incluye una CLI sin dependencias externas. Requiere Node.js 18 o posterior y analiza los mismos ZIP sin subirlos a ningún servicio.

```bash
npm test

# Inventario, hallazgos y controles verificables
node bin/appian-atlas.js analyze app.zip \
  --inspection inspect-result.json \
  --tests test-run-result.json \
  --target-version 26.3 \
  --output atlas-report.json

# Cambios semánticos, incompatibilidades e impacto transitivo
node bin/appian-atlas.js compare release-1.zip release-2.zip \
  --fail-on high \
  --format markdown \
  --output impact-report.md

# Diccionario legible de todos los Record Types
node bin/appian-atlas.js records app.zip --format markdown
```

`analyze` devuelve código `2` cuando alcanza el umbral de `--fail-on` (`error`, `warning` o `none`). Con `--target-version` añade el resumen de migración; el informe incluye además cobertura efectiva, configuración ambiental, objetos candidatos y contratos detectados. `compare` hace lo mismo para `breaking`, `high`, `any` o `none`. Los errores de uso o lectura devuelven código `1`. El JSON generado usa `schemaVersion: "1.0.0"`, incluye evidencia con ruta y línea y es apto para archivarlo como artefacto del pipeline.

Para integrarlo con GitHub Code Scanning u otra herramienta compatible, usa `--format sarif --output appian-atlas.sarif`; los hallazgos conservan la ruta interna del objeto y la línea de evidencia dentro del paquete.

## Uso rápido de Process Builder

> 📖 **Manual de usuario**: pulsando **«📖 Manual»** en la barra superior se abre el manual completo dentro de la app (con buscador). La fuente es [`MANUAL_DE_USUARIO.md`](MANUAL_DE_USUARIO.md), que `build.py` convierte e incrusta en `index.html`.

1. Abre `index.html` con doble clic (es autocontenido: no necesita servidor ni dependencias).
2. Opcionalmente, conecta el **ZIP exportado de Appian**. Builder reutiliza los Record Types/CDT como tipos de input y permite seleccionar un Process Model real como base. El ZIP se analiza localmente y el contexto compartido no guarda código completo ni valores de constantes.
3. También puedes empezar desde cero: en **«1 · Describe el proceso»** escribe qué hace y pulsa **⚡ Generar modelo** o **✨ Generar con IA**.
4. La **barra de estado** te guía: marca en verde lo que está listo y en ámbar lo que falta; haz clic en un aviso para saltar al punto.
5. Ajusta lo generado en **«2 · Modelo del proceso»**. En el detalle de los nodos con expresión puedes insertar referencias legibles a reglas, interfaces, constantes, Record Types y procesos del paquete conectado.
6. Revisa el diagrama y exporta o previsualiza en **«4 · Exportar»**.

## Generación con IA

El botón **✨ Generar con IA** analiza la descripción con un modelo de lenguaje y monta el modelo completo (inputs, nodos, ramas, roles). Proveedores soportados desde el navegador:

- **Ollama (local)** — gratis y privado (`http://localhost:11434`, p. ej. `qwen2.5:7b`).
- **Anthropic Claude** — nube, requiere clave API (solo se mantiene durante la sesión; no se guarda de forma permanente).
- **OpenAI-compatible** — LM Studio, llama.cpp, vLLM, gateways…

La nube de **OpenAI** no se puede llamar desde el navegador (bloqueó CORS en 2025). El módulo `js/ai.js` pide al modelo un JSON estructurado (`name`, `inputs`, `steps`, `branches`) y lo convierte al modelo de la app reutilizando el parser y `buildConnections`; los errores de formato se ignoran con avisos y el resto se construye igual. Pruebas del conversor en `test/ai_test.js` (`node test/ai_test.js`).

## Formato de entrada (lenguaje natural)

El asistente entiende frases en español (y nociones básicas de inglés). Pulsa **«¿Cómo escribo el proceso?»** en la app para ver el formato:

```
Proceso de solicitud de vacaciones.
Inputs: empleado (texto), dias (número), fechaInicio (fecha), motivo (texto).
El empleado solicita vacaciones.
El jefe de departamento revisa la solicitud.
Si la solicitud está aprobada, RRHH registra las vacaciones en el sistema y notifica al empleado.
Si no, se notifica el rechazo al empleado.
En paralelo se actualiza el calendario y se archiva el expediente.
Tras 5 días se comprueba la correcta asignación.
Fin.
```

- **Título**: `Proceso de X` (o `X process`) da el nombre del modelo. Si es `Proceso para + infinitivo` («Proceso para rellenar un documento…»), la acción también se crea como nodo.
- **Inputs**: `Inputs: nombre (tipo)`, `Entradas: …`, `Variables: …`, `pv!nombre`, o `El proceso recibe X, Y`.
  Tipos reconocidos: texto, número, entero, decimal, booleano, fecha, fecha y hora, hora, contraseña, diccionario, documento, lista de… (vector), etc.
- **Nodos**: se clasifican por el verbo:
  - `solicita / rellena un formulario / introduce datos / sube un documento…` → **Entrada de usuario**
  - `revisa / aprueba / valida / resuelve / gestiona / lee un documento…` → **Tarea de usuario**
  - `calcula / actualiza / registra / genera / escribe en el record / da de alta…` → **Tarea de script**
  - `lee / clasifica / procesa con IA`, `el sistema clasifica…` → **Tarea de script** (automática)
  - `notifica / envía un correo / avisa…` → **Enviar correo** (el destinatario «al gestor» se asigna como rol: `user(cons!GESTOR)`)
  - `tras X días / espera…` → **Temporizador**
  - `si … si no…` → **Compuerta exclusiva** (ramas «Sí» / «No»)
  - `en paralelo…` → **Compuerta paralela**
  - «se clasifica según el tipo, hay 3 tipos» → **Compuerta exclusiva con una rama por tipo** (N ramas) + script de clasificación
- **Tiempos verbales**: se entienden presente, **futuro** (`subirá`, `se leerá con IA`) y **subjuntivo** (`una vez termine…`), con o sin tildes. Los marcadores de secuencia (`Primero…`, `Después…`, `Una vez termine…`) ordenan el flujo sin crear nodos.
- **Asignado a**: se extrae el rol al inicio de la frase (`El jefe de departamento…`, `RRHH…`, `The manager…`) o el destinatario en correos (`…un correo al gestor`).
- **Fin**: `Fin.`, `End.` cierra el proceso.

## Plantillas y modelos guardados

- **🗂 Plantillas** (barra superior): catálogo de procesos listos para usar — solicitud de vacaciones, solicitud de compra, gestión de incidencias TI, alta de empleado y aprobación en 2 niveles. Un clic carga inputs, nodos (con expresiones pre-rellenadas), roles y flujo completos (`js/templates.js`, 5 plantillas con pruebas en `test/templates_test.js`).
- **🗃 Mis modelos**: guarda el modelo actual con nombre y gestiona **varios modelos** (cargar, duplicar, renombrar, borrar). Se guardan en localStorage aparte del autosave del modelo en curso.

## Expresiones Appian (listas para copiar)

Cada nodo que lo necesita lleva su **expresión Appian pre-rellenada y editable** (`js/expressions.js`), generada automáticamente al generar, importar o cargar plantilla:

- **Script** → `rule!NombreDeLaRegla(...)` si menciona una regla, o plantilla `a!localVariables(...)`.
- **Compuerta/decisión** → condición sobre `pv!` (intenta leer comparaciones: «importe supera 10000» → `pv!importe > 10000`).
- **Temporizador** → `days(5)` según la descripción («tras 5 días»).
- **Correo** → `user(cons!GRUPO)` del rol asignado o `pv!correoDestino`.
- **Subproceso** → `process!NombreDelSubproceso`.
- **Tareas de usuario** → asignación calculada `user(cons!GRUPO)` / `user("mail")` desde la pestaña Roles.

Botones: **📋** en cada fila de la tabla de nodos copia la expresión/asignación del nodo; **✦ Plantilla** y **⧉ Copiar** en el detalle del nodo; **✦ Expresiones** rellena los que añadas a mano. La guía Appian y el XML incluyen estas expresiones.

## Editor

- **Inputs**: nombre, tipo de Appian, vector (lista) y dirección (INPUT / OUTPUT / INPUT_OUTPUT). Duplica con ⧉.
- **Nodos**: nombre, tipo (con punto de color), asignado a; reordena con ▲▼, **duplica con ⧉** y elimina con 🗑. Clic en una fila selecciona el nodo en el diagrama.
- **🧹 Normalizar nombres**: convierte los nombres de las variables (`pv!`) y los valores `cons!` a identificadores válidos de Appian (camelCase, sin tildes ni espacios) de un solo clic.
- **Flujo**: conexiones Desde → Hacia con condición; botón **Auto-conectar** reconstruye el flujo según el orden de los nodos y las ramas de las compuertas.
- **Roles Appian**: mapea cada rol del proceso a un **grupo** (`cons!NOMBRE_GRUPO`) o **usuario** (`user(...)`) de Appian. Se siembran solos desde los asignados; el botón «↻ Desde los nodos» los regenera.
- **Deshacer / rehacer**: botones ↩/↪ en la cabecera del modelo o atajos `Ctrl+Z` (deshacer) y `Ctrl+Shift+Z` / `Ctrl+Y` (rehacer). Se guarda hasta 60 pasos.

## Diagrama

- **Zoom**: botones − / + / ⤢ (ajustar al contenedor) o rueda del ratón con `Ctrl/⌘` pulsado. El zoom se aplica también a la exportación PNG.
- **Selección**: al hacer clic en un nodo se resalta en el diagrama **sus conexiones de entrada y salida** y se abre su detalle editable.

## Detalle del nodo (editable)

Haz clic en un nodo del diagrama:

- Nombre, tipo, asignado a y descripción.
- **Variables de entrada/salida del nodo** (node inputs/outputs): mapea `pv!variable` a un nombre local, como en Appian Designer.
- **Expresión Appian** pre-rellenada para todos los nodos que la llevan (script, compuerta, temporizador, correo, subproceso), con botones **✦ Plantilla** y **⧉ Copiar**.
- En tareas de usuario, la **asignación Appian** calculada (`user(cons!GRUPO)` / `user("mail")`) con su botón de copiar.

## Checklist de calidad (barra de estado)

Valida en vivo: nombre definido, nodo de inicio y fin, inputs, conexiones válidas (incluye detección de **duplicadas y bucles**), flujo conectado (desde Inicio), compuertas con 2+ salidas, roles mapeados, **identificadores Appian válidos** (variables sin tildes, espacios ni caracteres raros) y **expresiones Appian pre-rellenadas**. Todo en verde = **«✓ Listo para exportar»**. Los avisos del generador se muestran aparte y se limpian al editar.

## Exportación

| Formato                    | Uso                                                                                                                                                                                                                                                                                                                |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **📥 Importar en Appian**  | ⭐ Asistente guiado en 5 pasos (crear modelo → variables → roles → nodos → conexiones y revisión) con botones de **copiar/pegar** para montar el proceso en Appian Designer con el menor trabajo posible. Es la forma más parecida a «importar» que permite Appian.                                                |
| **Guía Appian** (Markdown) | ⭐ Documento paso a paso para montar el modelo en Appian Designer tal cual: crear el modelo, variables pv! (tipo/dirección/vector), roles con `cons!`/`user()`, nodos en orden con su tipo Appian, asignaciones, variables de entrada/salida, expresiones de script, conexiones con condiciones y checklist final. |
| **Appian XML**             | `processModel` con `processVariables`, `roles`, `processNodes` (incluye `assignees` con `cons!`/`user()`, `nodeInputs`/`nodeOutputs` y `expressions`) y conexiones.                                                                                                                                                |
| **BPMN 2.0**               | XML estándar con diagrama (BPMNDI): abre en bpmn.io, Camunda, etc. Se puede **volver a importar** con «⬆ Importar BPMN» (round-trip completo).                                                                                                                                                                    |
| **JSON**                   | Definición estructurada del modelo (con roles, expresiones y mapeos).                                                                                                                                                                                                                                              |
| **PNG diagrama**           | Imagen del diagrama a 2x (para documentación).                                                                                                                                                                                                                                                                     |
| **CSV nodos**              | Checklist de montaje (abre en Excel).                                                                                                                                                                                                                                                                              |
| **ZIP (todo)**             | Paquete con `LEEME.txt`, la guía, el **manual de usuario**, los tres formatos y el CSV.                                                                                                                                                                                                                            |

Además: **vista previa** de cada formato en un modal (con Copiar / Descargar), copia directa del XML/JSON al portapapeles, **⬆ Importar JSON** para recuperar un modelo desde el JSON exportado (round-trip completo: el `processModel.json` del ZIP vuelve a entrar por aquí) y **⬆ Importar BPMN** para traer un BPMN 2.0 (propio o de Camunda/bpmn.io) al editor conservando tipos, asignaciones, condiciones y temporizadores.

## Sobre el despliegue automático en Appian (investigación)

Generar un paquete **importable directamente por Appian** desde fuera de la plataforma **no es viable de forma fiable**. Verificado en la documentación oficial (Appian 26.x, agosto 2026):

- La exportación oficial de Appian (zip con `app.xml`, carpetas de objetos y ficheros `<uuid>.properties` + contenido XML) es un formato **propietario y no documentado**, dependiente de la versión, con cientos de atributos internos (schemas de actividad, seguridad, dependencias…) que solo pueden reproducirse con una exportación real de referencia. Appian solo acepta UUIDs propios _dentro de una exportación real editada_ — no un paquete fabricado desde cero.
- **Appian MCP Server** (la vía moderna de integrar IA con Appian) solo puede **invocar** modelos de proceso y reglas ya existentes: no permite crearlos desde fuera (docs: «Process models: Start process models that are available as MCP tools»).
- Las herramientas **DevOps de Appian** (Automated Deployment Manager / Import Manager) automatizan la importación de paquetes **producidos por la propia plataforma**, no de terceros.
- No hay API pública para crear modelos de proceso; la API Java `ProcessDesignService.createProcessModel()` corre **dentro del servidor Appian** (requiere plugin o código en el JAR), inaccesible desde una web.

Por eso la app incluye el asistente **📥 Importar en Appian** (montaje guiado con copiar/pegar en Designer) y la **Guía Appian**: la referencia fiel, en orden y con todos los valores exactos (nombres, tipos, `cons!`, expresiones), para crear el modelo en Appian Designer sin interpretar nada.

## Otros detalles

- **Persistencia**: el modelo y la descripción se guardan automáticamente en el navegador (localStorage); al recargar se recupera. «Nuevo» borra lo guardado.
- **Atajos**: `Ctrl/⌘ + Enter` para generar, `Ctrl+Z` / `Ctrl+Shift+Z` (o `Ctrl+Y`) para deshacer/rehacer (excepto mientras escribes en el textarea de descripción), `Esc` para cerrar modales.
- El trabajo se guarda al vuelo, sin botón de guardar.

## Estructura

```
appian-process-builder/
├── appian-architecture.html # Atlas for Appian: explorador y auditor de paquetes
├── index.html            # App autocontenida (generada; ábrela directamente)
├── index.template.html   # Plantilla de la app (con marcadores)
├── styles.css            # Estilos
├── build.py              # Empaca estilos + js/ + manual en index.html  (python3 build.py)
├── MANUAL_DE_USUARIO.md  # Manual de usuario completo (fuente del modal «📖 Manual»)
├── js/
│   ├── parser.js         # Parser lenguaje natural -> modelo (también funciona en Node)
│   ├── generator.js      # XML Appian, BPMN 2.0, JSON y layout del diagrama
│   ├── zip.js            # Escritor ZIP mínimo (sin dependencias)
│   ├── zip-reader.js     # Lector ZIP local con límites de seguridad para Atlas
│   ├── docs-studio.js    # Motor puro de documentación técnica/funcional y CSV de Composer
│   ├── atlas-dependencies.js # Referencias internas, apps compartidas y precedentes por confirmar
│   ├── atlas-process-layout.js # Posicionamiento de Process Models respetando el diagrama de Appian
│   ├── atlas-process-resilience.js # Errores, SLA, rutas muertas y finales de procesos
│   ├── atlas-performance.js # Consultas y refrescos interpretados semánticamente
│   ├── atlas-test-planner.js # Cobertura efectiva y regresión priorizada por impacto
│   ├── atlas-release.js   # Preparación determinista de despliegues
│   ├── atlas-impact.js    # Entorno, retirada segura, contratos y migración
│   ├── diagram.js        # Renderizador SVG del diagrama
│   ├── ai.js             # Generación con IA (Ollama, Anthropic, OpenAI-compatible)
│   ├── expressions.js    # Expresiones Appian por defecto por tipo de nodo + asignaciones
│   ├── templates.js      # Biblioteca de plantillas de procesos
│   ├── bpmn.js           # Importador BPMN 2.0 (parser XML sin DOM)
│   └── app.js            # Interfaz (estado, checklist, editor, exportación)
├── test/
│   ├── parser_test.js    # Pruebas del parser (node test/parser_test.js)
│   ├── ai_test.js        # Pruebas del conversor de IA
│   ├── bpmn_test.js      # Pruebas del importador BPMN (round-trip + externos)
│   ├── atlas_test.js     # Pruebas de seguridad y regresión de Atlas for Appian
│   ├── docs_studio_test.js # Generación, trazabilidad, CSV y escape de contenido
│   ├── security_test.js  # Ciclos de layout y privacidad de claves de IA
│   └── templates_test.js # Pruebas de plantillas y expresiones
└── README.md
```

Para desarrollar: edita `js/*.js`, `styles.css` o `MANUAL_DE_USUARIO.md`, ejecuta `python3 build.py` y abre `index.html`. Los módulos `parser.js`, `generator.js` y `zip.js` son puros (sin DOM) y se pueden probar en Node.
