# Manual de usuario — Appian Process Builder

**Appian Process Builder** es una aplicación web que automatiza la creación de modelos de proceso de Appian: describes el proceso en lenguaje natural y la herramienta genera los **inputs**, los **nodos** (con tipo de Appian, asignación y detalle), los **roles** y las **conexiones** del flujo, todo editable en un diagrama interactivo y exportable a varios formatos.

> Proyecto independiente, no afiliado ni respaldado por Appian Corporation. Las salidas son material de apoyo y deben revisarse siempre en Appian Designer.

---

## Índice

1. [Cómo abrir la aplicación](#1-cómo-abrir-la-aplicación)
2. [Inicio rápido (5 pasos)](#2-inicio-rápido-5-pasos)
3. [Pantalla principal](#3-pantalla-principal)
4. [Paso 1 · Describe el proceso](#4-paso-1--describe-el-proceso)
5. [Plantillas y modelos guardados](#5-plantillas-y-modelos-guardados)
6. [Generar con IA](#6-generar-con-ia)
7. [Paso 2 · Modelo del proceso](#7-paso-2--modelo-del-proceso)
8. [Paso 3 · Diagrama](#8-paso-3--diagrama)
9. [Paso 4 · Exportar](#9-paso-4--exportar)
10. [Barra de estado y checklist de calidad](#10-barra-de-estado-y-checklist-de-calidad)
11. [Deshacer/rehacer y atajos de teclado](#11-deshacerrehacer-y-atajos-de-teclado)
12. [Guardado automático](#12-guardado-automático)
13. [Preguntas frecuentes](#13-preguntas-frecuentes)
14. [Nota sobre Appian](#14-nota-sobre-appian)

---

## 1. Cómo abrir la aplicación

No necesita instalación, servidor ni conexión a internet:

1. Entra en la carpeta `appian-process-builder/`.
2. Haz **doble clic** en el archivo `index.html`.
3. Se abrirá en tu navegador (Chrome, Edge, Firefox, Safari…).

La aplicación empieza vacía para que elijas cómo trabajar: conectar un ZIP real de Appian, cargar una plantilla o describir un proceso desde cero. Todo tu trabajo se guarda automáticamente en el navegador, así que puedes cerrar y volver a abrir sin perder nada.

---

## 2. Inicio rápido (5 pasos)

1. **Elige el punto de partida**: conecta un ZIP de Appian, escribe el proceso en lenguaje natural o carga una plantilla/ejemplo.
2. **Crea o recupera el modelo**: selecciona un Process Model del ZIP y pulsa **Cargar proceso**, o usa **⚡ Generar modelo** / **✨ Generar con IA**.
3. **Revisa la barra de estado**: arriba verás un checklist; si algo está en ámbar, haz clic en la píldora para ir al punto que falta.
4. **Ajusta lo generado** en el **Paso 2** (inputs, nodos, flujo y roles) y en el **Paso 3** (diagrama: haz clic en un nodo para ver y editar su detalle).
5. **Exporta** en el **Paso 4**: guía de montaje para Appian, XML, BPMN, JSON, PNG, CSV o el ZIP con todo.

### 2.1 Trabajar con una aplicación real

En **Contexto de la aplicación**, pulsa **Importar ZIP de Appian** o arrastra el archivo exportado desde Appian Designer. El análisis se ejecuta localmente en el navegador.

Al conectarlo:

- Los Record Types y CDT del paquete aparecen como tipos disponibles en los inputs.
- Puedes elegir un Process Model existente y cargar como base su nombre, variables, nodos y conexiones detectadas.
- En el detalle de un nodo con expresión puedes insertar referencias legibles a reglas, interfaces, constantes, Record Types y otros procesos.
- El contexto compartido con Atlas conserva metadatos útiles, pero no el código completo ni los valores de las constantes.

También puedes abrir primero **Analizar aplicación**, seleccionar un Process Model en Atlas y pulsar **Abrir como base editable en Process Builder**.

---

## 3. Pantalla principal

| Zona | Qué es |
|---|---|
| **Barra superior** | Navegación entre **Analizar aplicación** y **Diseñar proceso**, acceso a **Plantillas**, **Mis modelos** y el menú **Más** (ejemplo, nuevo proceso, IA y manual). |
| **Barra de estado** | Checklist de calidad en vivo: verde = listo, ámbar = revisar. Clic en una píldora salta al punto. |
| **Columna izquierda** | Contexto opcional de la aplicación, **Paso 1** (descripción del proceso) y **Paso 2** (editor del modelo: pestañas Inputs / Nodos / Flujo / Roles). |
| **Columna derecha** | **Paso 3** (diagrama + detalle del nodo) y **Paso 4** (exportación). |

---

## 4. Paso 1 · Describe el proceso

### 4.1 Formato del texto

Escribe frases sueltas separadas por puntos. El asistente entiende:

- **Título** → nombre del modelo
- **Título con acción** → «Proceso para + infinitivo» («Proceso para rellenar un documento…») crea además el nodo de esa acción
- **Inputs** → variables de proceso (`pv!`)
- **Acciones** → nodos (el verbo decide el tipo)
- **Condiciones** → compuertas exclusivas
- **Paralelismo** → compuertas paralelas
- **Clasificación por tipos** → «se clasifica según el tipo, hay 3 tipos» crea una compuerta con una rama por tipo
- **Fin** → cierre del proceso

**No hace falta un formato rígido**: se reconocen el **presente** («el usuario sube…»), el **futuro** («subirá», «se leerá») y el **subjuntivo** («una vez termine…»), con o sin tildes (`subirá` o `subira`). Los marcadores de secuencia («Primero…», «Después…», «Una vez termine…») se ignoran como nodos y solo ordenan el flujo.

Ejemplo completo:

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

### 4.2 El título

Empieza por **«Proceso de …»** (o «… process» en inglés):

- `Proceso de solicitud de vacaciones` → nombre `SolicitudDeVacaciones`
- `Proceso de compra` → nombre `Compra`

Si el título usa **«Proceso para + infinitivo»**, la acción también se convierte en nodo:

- `Proceso para rellenar un documento de word con información traida de una regla` → nodos `Obtener información de la regla` y `Rellenar documento de word` (tareas de script)

### 4.3 Los inputs (variables de proceso)

Se declaran con dos puntos o con «el proceso recibe»:

- `Inputs: empleado (texto), dias (número), fechaInicio (fecha), motivo (texto)`
- `Entradas: nombre (texto), importe (número)`
- `Variables: presupuesto (número)`
- `El proceso recibe un pedido (documento) y un proveedor (texto)`

Tipos reconocidos (entre paréntesis):

| Escribes | Tipo Appian |
|---|---|
| texto, text, string | Text |
| número, numérico, importe, cantidad… | Number |
| entero, integer | Integer |
| decimal | Decimal |
| booleano, sí/no | Boolean |
| fecha | Date |
| fecha y hora | DateTime |
| hora | Time |
| contraseña | Password |
| diccionario | Dictionary |
| usuario / grupo | User / Group |
| documento | Document |
| carpeta | DocumentFolder |
| registro | Record |
| lista de X, vector de X | Vector de X |

Si no indicas tipo, se asigna **Text** por defecto.

### 4.4 Los nodos (el verbo decide el tipo)

El primer verbo de la frase clasifica el nodo:

| Verbo de ejemplo | Tipo de nodo Appian |
|---|---|
| solicita, rellena un formulario, introduce datos, presenta la solicitud, sube un documento/PDF | Entrada de usuario |
| revisa, aprueba, valida, resuelve, gestiona, lee un documento | Tarea de usuario |
| calcula, actualiza, registra, genera, escribe en el record, crea un expediente | Tarea de script |
| lee/clasifica/procesa con IA, el sistema clasifica | Tarea de script (automática) |
| notifica, envía un correo, avisa, manda un email | Enviar correo |
| tras 5 días, espera, plazo de | Temporizador |
| si … si no … | Compuerta exclusiva (ramas Sí / No) |
| en paralelo … | Compuerta paralela |
| decide si, comprueba si | Decisión |
| subproceso, invoca el subproceso | Subproceso |

Las formas verbales se entienden en cualquier tiempo: `subirá`, `se leerá con IA`, `clasificará`, `escribirá` (futuro) y `termine`, `finalice` (subjuntivo) se interpretan igual que el presente.

### 4.5 Las condiciones y las ramas

- `Si <condición>, <acción>. Si no, <acción>.` crea una **compuerta exclusiva** con dos ramas: la primera acción con condición **Sí** y la segunda con **No**.
- `En paralelo se hace A y se hace B.` crea una **compuerta paralela**: las dos acciones salen a la vez y el flujo continúa cuando ambas terminan.
- `Tras 5 días se comprueba…` crea un **temporizador**.
- **Clasificación por tipos (N ramas)**: si el proceso dice que algo se clasifica según el tipo y hay varios tipos, la app crea la **compuerta exclusiva con una rama por tipo** y una tarea placeholder para cada uno:

```
…se leerá con IA y se clasificará según el tipo, hay 3 tipos.
Cada tipo tendrá una tarea diferente, y una vez termine se escribirá en el record…
```

Genera `Clasificar solicitud [script] → ¿Tipo de solicitud? [exclusiva]` con 3 ramas (`Tipo 1`, `Tipo 2`, `Tipo 3`) y sus tareas, que convergen después en la siguiente acción (`Escribir en el record de solicitud`). Edita las tareas de cada rama en el editor.

### 4.6 Asignaciones (roles)

El rol se extrae al principio de la frase:

- `El jefe de departamento revisa la solicitud` → asignado a «Jefe de departamento»
- `RRHH registra las vacaciones` → asignado a «RRHH»
- `The manager approves…` → asignado a «Manager»

Cada rol detectado se mapea automáticamente a un grupo `cons!NOMBRE_GRUPO` (o usuario `user(...)`) en la pestaña **Roles Appian**.

En los correos, el destinatario («se envía un correo **al gestor**») también se asigna como rol: el nodo se llama `Enviar correo al gestor` y su expresión queda lista como `user(cons!GESTOR)`.

### 4.7 Fin

`Fin.` (o `End.`) cierra el proceso con un nodo de fin. No hace falta escribirlo: si lo olvidas, el proceso se cierra igualmente.

> 💡 Pulsa **«¿Cómo escribo el proceso?»** dentro de la aplicación para ver este resumen mientras escribes.

---

## 5. Plantillas y modelos guardados

### 5.1 🗂 Plantillas

El botón **🗂 Plantillas** de la barra superior abre un catálogo de **procesos listos para usar**: solicitud de vacaciones, solicitud de compra, gestión de incidencias TI, alta de empleado y aprobación en 2 niveles.

- Cada tarjeta muestra el tipo de proceso, un resumen, sus etiquetas y el tamaño (nodos, inputs, conexiones).
- Pulsa **Cargar** para abrirla en el editor: inputs, nodos (con sus expresiones pre-rellenadas), roles y flujo completos. Se puede deshacer la carga con `Ctrl+Z`.
- Es el punto de partida más rápido para procesos habituales: cárgala y ajusta solo lo que cambie.

### 5.2 🗃 Mis modelos

El botón **🗃 Mis modelos** abre la biblioteca personal de modelos guardados:

- **💾 Guardar actual**: guarda el modelo que tienes en el editor con el nombre indicado (se sobreescribe si ya existe uno con ese nombre).
- Cada modelo guardado muestra su nombre, nº de nodos y fecha, con acciones: **Cargar**, **Duplicar**, **Renombrar** y **Borrar**.
- A diferencia del guardado automático (que solo conserva el último trabajo), aquí puedes mantener **varios modelos** a la vez.

---

## 6. Generar con IA

Además del analizador por reglas (**⚡**), la aplicación puede **analizar la descripción con un modelo de lenguaje** y montar el modelo completo (inputs, nodos, ramas, roles) de forma más libre y robusta: entiende texto informal, descripciones largas y condiciones complejas que el analizador por reglas no cubre.

### 6.1 Configurar (una sola vez)

1. Pulsa el botón **✨ IA** de la barra superior.
2. Elige el **proveedor**:
   - **Ollama (recomendado)** — gratuito y 100 % local. Dentro del modal hay un panel **«¿Cómo preparar Ollama?»** con los 3 pasos: instalar [Ollama](https://ollama.com), abrirlo una vez (queda en segundo plano en el puerto 11434) y descargar el modelo con `ollama pull qwen2.5:7b`. Nada sale de tu equipo.
   - **Anthropic Claude** — en la nube; introduce tu clave de API (solo se mantiene durante la sesión y no se guarda de forma permanente).
   - **OpenAI-compatible** — para servidores locales (LM Studio, llama.cpp…) u otros gateways con esa API.
   - La nube de **OpenAI** no se puede usar desde el navegador (bloqueó las llamadas CORS en 2025).
3. Pulsa **Probar conexión** para comprobar que todo funciona y **Guardar**.

> 💡 Si no hay conexión, el aviso te dice exactamente qué hacer («Instala Ollama… ábrelo… descarga el modelo…») y abre este modal automáticamente para que revises la configuración.

### 6.2 Generar

1. Escribe la descripción en el **Paso 1** (no hace falta seguir el formato estricto del ⚡: la IA entiende texto libre).
2. Pulsa **✨ Generar con IA**.
3. La IA devuelve los **pasos** y sus **ramas**; la app los valida, construye el flujo y los muestra en el editor igual que con ⚡, listos para ajustar y exportar.

> 💡 Si la IA devuelve algo incompleto (p. ej. una compuerta sin ramas válidas), la app lo ignora con un aviso y construye el resto. Todo lo generado es editable y deshacible (`Ctrl+Z`) igual que con el ⚡.

---

## 7. Paso 2 · Modelo del proceso

En la cabecera de esta tarjeta puedes cambiar el **nombre** y la **descripción** del proceso, y ver el resumen (nº de inputs, nodos, conexiones y roles). Junto al resumen están los botones **↩ Deshacer** y **↪ Rehacer**.

### 7.1 Pestaña Inputs

Lista las variables de proceso (`pv!`) del modelo:

- **Nombre**: debe ser un identificador Appian válido (sin tildes, sin espacios). El botón **🧹 Normalizar nombres** lo corrige automáticamente.
- **Tipo**: uno de los tipos de Appian.
- **Vector**: marca si es una lista de ese tipo.
- **Dirección**: `INPUT` (entrada), `OUTPUT` (salida) o `INPUT_OUTPUT` (ambas).
- Botón **⧉** duplica el input y **🗑** lo elimina.

### 7.2 Pestaña Nodos

Cada nodo del proceso con:

- **Punto de color** según el tipo (coincide con el diagrama).
- **Nombre** y **tipo de Appian** (desplegable).
- **Asignado a**: rol o usuario; al escribirlo se añade solo a la pestaña Roles si no existe.
- Botón **📋**: copia al portapapeles la **expresión Appian** del nodo (o su asignación `user(cons!…)` en las tareas de usuario) para pegarla directamente en Appian Designer.
- Botones: **▲▼** reordenar, **⧉** duplicar, **🗑** eliminar.
- **✦ Expresiones**: pre-rellena la **expresión Appian** de todos los nodos que la necesitan y aún no la tienen (`rule!…` o plantilla `a!localVariables` en scripts, `pv!…` en compuertas, `days(…)` en temporizadores, `user(cons!…)` o `pv!correoDestino` en correos, `process!…` en subprocesos). Al generar o importar un modelo, las expresiones ya vienen pre-rellenadas; este botón sirve para los nodos que añadas o edites después.

Haz clic en cualquier parte de una fila (fuera de los controles) para **seleccionar el nodo en el diagrama**.

### 7.3 Pestaña Flujo

Cada fila es una conexión **Desde → Hacia**, con una **condición** opcional (normalmente «Sí» / «No» en compuertas):

- **+ Añadir conexión**: crea una conexión del primer al último nodo.
- **↻ Auto-conectar**: reconstruye todo el flujo según el orden de los nodos y las ramas de las compuertas (útil después de reordenar o cambiar tipos).

### 7.4 Pestaña Roles Appian

Mapa de cada rol del proceso a su asignación real en Appian:

| Rol | Tipo | Valor |
|---|---|---|
| Jefe de departamento | Grupo (cons!) | `cons!JEFE_DE_DEPARTAMENTO` |
| Manager | Usuario (user()) | `user("mail@empresa.com")` |

- Se siembran solos desde los asignados de los nodos.
- **↻ Desde los nodos**: regenera los que falten.
- **+ Añadir rol**: crea uno a mano.
- Cambia el **tipo** entre Grupo (`cons!`) y Usuario (`user()`); el valor por defecto se ajusta solo.
- Los valores `cons!` se generan sin tildes y en mayúsculas.

---

## 8. Paso 3 · Diagrama

### 8.1 Lectura del diagrama

- Los nodos se dibujan de izquierda a derecha según el flujo, con su **tipo** (inicio, entrada, tarea, script, compuerta, temporizador, correo, fin), su **nombre** y su **asignado**.
- Las flechas son las **conexiones**; las etiquetas sobre las flechas son las **condiciones** (Sí / No).
- La leyenda bajo el título del diagrama explica los símbolos.

### 8.2 Zoom

- Botones **− / +** para alejar/acercar y **⤢** para ajustar el diagrama al contenedor.
- También funciona la **rueda del ratón con `Ctrl`** (o `⌘`) pulsado.
- El zoom también se aplica a la exportación **PNG**.

### 8.3 Selección de nodo y detalle editable

Haz clic en un nodo (en el diagrama o en la tabla de nodos):

- Se **resalta** el nodo y **sus conexiones de entrada y salida**.
- Se abre el panel **Detalle del nodo** con campos editables:
  - **Nombre** y **tipo** (con su equivalente Appian).
  - **Asignado a** y **descripción**.
  - **Expresión Appian** para los nodos que la llevan (scripts, compuertas, temporizadores, correos, subprocesos), con botones **✦ Plantilla** (inserta la expresión por defecto del tipo) y **⧉ Copiar**. Ya viene pre-rellenada al generar, importar o cargar una plantilla.
  - Con un ZIP conectado, **Insertar objeto de la aplicación** añade por nombre una regla, interfaz, constante, Record Type o Process Model, sin obligarte a copiar UUID internos.
  - En las tareas de usuario, la **Asignación Appian** calculada (`user(cons!GRUPO)` o `user("mail")` según el rol) con su botón **⧉ Copiar**.
  - **Variables de entrada/salida del nodo** (node inputs/outputs): mapea `pv!variable` → `local!nombre`, igual que en Appian Designer. Botón **+ Añadir variable** para más filas.

---

## 9. Paso 4 · Exportar

La tarjeta de exportación ofrece:

| Botón | Qué genera |
|---|---|
| **📥 Importar en Appian** | ⭐ Asistente guiado en **5 pasos** (crear modelo → variables `pv!` → roles → nodos → conexiones y revisión) con botones de **copiar/pegar** por sección y por nodo: pegas cada valor en Appian Designer y marcas el paso. **Es la forma más parecida a «importar» que permite Appian.** |
| **Guía Appian** | ⭐ Documento Markdown paso a paso para montar el modelo en Appian Designer tal cual: variables `pv!`, roles `cons!`/`user()`, nodos en orden, mapeos y expresiones, conexiones y checklist final. |
| **Appian XML** | XML `processModel` orientado a Appian (variables, roles, nodos con asignaciones y mapeos, conexiones). Guía de referencia para el montaje. |
| **BPMN 2.0** | XML estándar con diagrama (BPMNDI): se abre en bpmn.io, Camunda y otras herramientas BPMN. |
| **JSON** | Definición estructurada del modelo. **Se puede volver a importar** con «⬆ Importar JSON». |
| **PNG diagrama** | Imagen del diagrama a 2x (para documentación, informes…). |
| **CSV nodos** | Checklist de nodos abrible en Excel. |
| **ZIP (todo)** | Paquete con `LEEME.txt`, la guía, el **manual de usuario**, los tres formatos y el CSV. |

Además:

- **Vista previa** de cada formato (Appian XML, BPMN, JSON, Guía) en un modal, con botones **Copiar** y **Descargar**.
- **Copiar XML / Copiar JSON**: copia directa al portapapeles.
- **⬆ Importar JSON**: pega un JSON exportado (o el `processModel.json` del ZIP) para recuperar un modelo completo. Puedes deshacer la importación con `Ctrl+Z`.
- **⬆ Importar BPMN**: pega un XML BPMN 2.0 (el exportado por esta app o de Camunda, bpmn.io…) o elige un archivo `.bpmn`, y la app lo convierte en modelo editable. Los tipos, asignaciones (`camunda:assignee`…), condiciones y temporizadores se conservan; lo que no se reconoce se ignora con un aviso. Round-trip completo con el botón «BPMN 2.0».
- **📥 Importar en Appian**: abre el asistente (también es el primer botón de la tarjeta). En el último paso muestra la **revisión final** con los puntos pendientes del checklist, para que no publiques el modelo en Designer con algo a medias.

---

## 10. Barra de estado y checklist de calidad

La barra situada bajo la cabecera valida el modelo en vivo:

- **✓ Listo para exportar** (todo verde) → el modelo cumple los requisitos mínimos.
- **Revisa N puntos** (ámbar) → haz clic en la píldora ámbar para saltar al punto.

Comprobaciones: nombre definido, nodo de inicio, nodo de fin, inputs declarados, conexiones válidas (sin duplicadas ni bucles), flujo conectado desde el inicio, compuertas con 2+ salidas, roles mapeados, identificadores Appian válidos y **expresiones Appian pre-rellenadas** (todos los nodos que las necesitan).

Los **avisos del generador** (frases que no reconoció del todo) se muestran en un recuadro amarillo dentro del editor y se limpian al editar.

---

## 11. Deshacer/rehacer y atajos de teclado

| Atajo | Acción |
|---|---|
| `Ctrl/⌘ + Enter` | Generar modelo (desde el cuadro de descripción) |
| `Ctrl/⌘ + Z` | Deshacer (excepto mientras escribes en el cuadro de descripción) |
| `Ctrl/⌘ + Shift + Z` o `Ctrl/⌘ + Y` | Rehacer |
| `Esc` | Cerrar modales (vista previa, importar JSON, configuración de IA) |

Los botones **↩ / ↪** de la cabecera del modelo hacen lo mismo. Se guardan hasta 60 pasos de historial.

---

## 12. Guardado automático

- El modelo y la descripción se guardan solos en el navegador (localStorage) unos instantes después de cada cambio.
- Al recargar o volver a abrir la página se recupera lo último.
- El botón **Nuevo** borra lo guardado y empieza de cero.
- Para conservar **varios modelos** a la vez usa **🗃 Mis modelos** (sección 5.2): ahí guardas copias con nombre y puedes cargarlas, duplicarlas, renombrarlas o borrarlas cuando quieras.

---

## 13. Preguntas frecuentes

**¿Qué significa que una píldora esté en ámbar?**
Que el modelo no cumple ese requisito mínimo. Haz clic en la píldora y la app te lleva al punto donde corregirlo.

**¿Cómo sé qué tipo de nodo se ha creado?**
Por el color y el icono en el diagrama (leyenda del Paso 3) o por la columna «Tipo» de la pestaña Nodos. Puedes cambiarlo en cualquier momento con el desplegable.

**¿Por qué mi variable tiene un aviso de «Identificadores Appian»?**
Porque contiene tildes, espacios o caracteres no permitidos (p. ej. «fecha de inicio»). Pulsa **🧹 Normalizar nombres** y se convertirá en `fechaDeInicio`.

**He borrado algo por error, ¿cómo lo recupero?**
Con **↩ Deshacer** o `Ctrl+Z`. Si acabas de importar un JSON o regenerar el modelo, también se puede deshacer.

**¿Puedo recuperar un modelo que exporté?**
Sí: exporta el JSON y luego usa **⬆ Importar JSON** (Paso 4) pegando ese contenido. Es un round-trip completo.

**¿La app necesita internet o instalación?**
No para lo esencial: `index.html` es un único archivo autocontenido y el analizador ⚡ funciona sin conexión. La generación **✨ con IA** necesita un proveedor: Ollama (local, sin internet) o una nube (Anthropic) con su clave. El trabajo se guarda en el navegador; la clave solo se conserva durante la sesión y se descarta al cerrarla.

**¿El XML de Appian se importa directamente en Appian?**
No: Appian no permite importar XML arbitrario. Usa el asistente **📥 Importar en Appian** (Paso 4) para montar el modelo en Designer copiando y pegando cada valor, o la **Guía Appian** como referencia completa; el XML es una referencia fiel de variables, nodos, asignaciones y conexiones.

---

## 14. Nota sobre Appian

Appian no permite importar paquetes fabricados fuera de la plataforma: su formato de exportación es propietario y solo puede producirlo Appian (verificado en la documentación oficial). Ni siquiera el **Appian MCP Server** (que solo puede *invocar* modelos ya existentes) ni las herramientas **DevOps** de Appian (que automatizan exportaciones generadas por la propia plataforma) ofrecen una vía para crear modelos desde fuera. Por eso la aplicación incluye el asistente **📥 Importar en Appian**: un montaje guiado en Designer con copiar/pegar en el que cada paso tiene todos los valores exactos (nombres, tipos, `cons!`, expresiones, condiciones) para crear el modelo siguiendo una lista, sin interpretar nada. Para más detalle sobre esta investigación, consulta el `README.md`.
