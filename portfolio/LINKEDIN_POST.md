# Publicación de lanzamiento

He construido la herramienta que me gustaría tener cuando recibo el ZIP de una aplicación Appian y necesito entenderla de verdad.

Se llama **Atlas for Appian**. Analiza el paquete localmente en el navegador y convierte sus objetos y definiciones en una visión más útil para desarrollo, arquitectura y despliegue.

El objetivo ha sido responder preguntas concretas:

- ¿Cómo está organizado el modelo de datos?
- ¿Qué consume este Record Type o esta regla?
- ¿Qué puede romperse si cambio un objeto?
- ¿Qué debería probar antes del despliegue?
- ¿Qué información falta para documentar bien la aplicación?
- ¿Cómo puedo partir de una buena plantilla técnica, funcional u operativa sin empezar desde una página en blanco?
- ¿En qué orden deberían prepararse los scripts de MariaDB?

Atlas interpreta Record Types, CDTs, Process Models, constantes, Web APIs e integraciones. También compara versiones, prepara un plan de regresión y ayuda con scripts de base de datos idempotentes.

Para la documentación genera plantillas técnicas, funcionales y operativas ya estructuradas. Las completa con la información observable del paquete y distingue qué está verificado, qué ha sido declarado por el usuario, qué se ha inferido y qué sigue pendiente de confirmar. Así el resultado sirve como punto de partida revisable, no como un volcado automático de cientos de objetos.

Todo el análisis del ZIP se hace en local. La demo pública utiliza únicamente datos sintéticos. Es un proyecto independiente que complementa Appian Designer e Inspect Package; la validación oficial sigue haciéndose en el entorno de destino.

Lo he desarrollado con un uso intensivo de **OpenAI Codex**. He definido el producto, aportado el conocimiento Appian, decidido la arquitectura, revisado falsos positivos y validado cada iteración. El proyecto también muestra una forma práctica de trabajar con IA manteniendo el criterio técnico y la responsabilidad sobre el resultado.

La versión actual pasa 25 archivos de pruebas automatizadas y se publica con licencia MIT.

Demo: https://vmlmappian.github.io/atlas-for-appian/

Código: https://github.com/VMLMappian/atlas-for-appian

Si trabajas con Appian, me interesa saber qué parte de una revisión o de un despliegue sigues haciendo a mano.

#Appian #SolutionArchitecture #DeveloperTools #SoftwareArchitecture #AIEngineering
