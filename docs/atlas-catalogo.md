# Atlas público de aprobaciones

## Copia revisada el 9 de diciembre de 2026

El [catálogo de Atlas del 7 de diciembre](https://authentic-aprobaciones-eco-novo.anthony08540.chatgpt.site/downloads/catalogo.json) contiene 773 filas. Se conservaron todas en 246 fichas identificadas por marca y serie. ECO Window Systems tiene 40 fichas, ECO NOVO 8, Mr. Glass 34 y ESWindows 164. La numeración de una serie puede repetirse entre marcas. Las grafías distintas de una misma marca, como `ES P251` y `ES-P251`, conservan sus propias URLs.

| Clasificación | Filas según la fuente del 7 de diciembre | Filas en las fichas tras el cotejo del 9 de diciembre |
| --- | ---: | ---: |
| En la lista vigente de la fuente | 438 | 438 |
| En trámite | 208 | 205 |
| Aprobadas para otra edición del código | 101 | 104 |
| Históricas, cerradas, vencidas o sustituidas | 21 | 21 |
| Correspondencia sin confirmar | 5 | 5 |
| **Total** | **773** | **773** |

Las 438 filas de la lista principal contienen 368 subproductos FL y 70 NOA. Las 773 filas contienen 768 identificadores regulatorios distintos. Se conservaron 504 anexos de expediente. Cada anexo se asocia a la vez por número de expediente y URL del registro. Los enlaces a documentos de variante y anexos incluyen 1.971 PDF distintos en el inventario de comprobación de la fuente. La fecha y las evidencias de ese inventario corresponden a la fuente.

## Muestra cotejada con los registros oficiales

| Marca y serie | Identificadores cotejados |
| --- | --- |
| ECO Window Systems 350 | FL32389.5-R7 (LMI), FL32389.6-R7 (SMI), NOA 22-0105.04 y 22-0105.05 (File Closed) |
| ECO NOVO 375 | FL47215.1-R0, con Eco Window Systems como fabricante registral |
| Mr. Glass MG-350 | FL41887.1-R2 y R3 (guillotina), FL41889.1-R2 y R3 (fija), FL41890.1-R2 y R3 (corrediza horizontal) |
| Mr. Glass 3000 | FL26942.1-R6 y FL26942.1-R7 |
| ESWindows 3000 | FL15983.1-R4, FL15983.1-R5 y NOA 23-0714.08 (File Approved) |

BCIS aprobó las tres revisiones R3 de MG-350 el 9 de diciembre para la edición 2026. Las fichas muestran el estado anterior, la fecha de la decisión y el enlace oficial. La copia del 7 de diciembre conserva el estado recibido para que se pueda comparar. [Guillotina](https://floridabuilding.org/pr/pr_app_dtl.aspx?param=wGEVXQwtDqu9fCsJXhMFy5FoGcWaH8z80gaaakUFWdhYERqhGu1h7A%3d%3d) · [Ventana fija](https://floridabuilding.org/pr/pr_app_dtl.aspx?param=wGEVXQwtDqu9fCsJXhMFyxJ1YClx9XO8ok%2bjbgNuSk26km1IRKY80A%3d%3d) · [Corrediza](https://floridabuilding.org/pr/pr_app_dtl.aspx?param=wGEVXQwtDqu9fCsJXhMFy1uXsW4lMgpsaYefYMlKj9n5FkP%2fhiq6dw%3d%3d)

La comprobación individual cubrió los 16 identificadores de la tabla. Para los otros 752 se validaron estructura, identidad, duplicados, asociación de enlaces e inventario de documentos. Su estado se atribuye a la copia fechada. La aplicabilidad a una obra requiere revisar el expediente y la configuración de ese proyecto.

## Referencias sin identificador

Las cinco filas se conservan en su ficha de origen con el estado de correspondencia sin confirmar.

| Serie de ECO Window Systems | Referencia de origen |
| --- | --- |
| E700-3 | Denominación de puerta corrediza con opción empotrada |
| 760 | El origen remite a la página comercial E700-3. La equivalencia está sin confirmar. |
| 850 | Dos filas independientes, una puerta francesa de apertura exterior y una puerta de fachada comercial |
| 1050 | El origen cita el PDF histórico del NOA 20-0224.03. La fila comercial carece de aprobación confirmada. |

Las 21 filas históricas y las cinco referencias anteriores carecen de PDF específico de variante en los campos de documentos. El PDF histórico citado por 1050 está en el campo de referencia y queda fuera del inventario de 1.971. La publicación de garantía EcoGuard se ofrece por separado como documento general del fabricante, con cobertura por serie sin confirmar.

## Actualización semanal

Arranca el frontend como de costumbre desde `frontend`. El arranque de producción documentado es `npm run start`, que ejecuta `next start` sobre la compilación existente. En desarrollo se usa `npm run dev`. En ambos casos el servidor de Next activa el mismo reloj y deja la línea `Atlas scheduler started` en su consola. La configuración predeterminada guarda el estado en `.atlas-local/`.

La compilación prepara el código. El servidor Node de Next inicia el reloj al ejecutar `register()`. [Punto de arranque de Next.js 15](https://nextjs.org/docs/15/app/api-reference/file-conventions/instrumentation)

Cada lunes a las **5:00 a. m. de Miami** el servidor descarga y valida el catálogo. Si la descarga queda incompleta o el archivo falla la validación, hace un único reintento a las **5:30 a. m.** del mismo lunes. La zona `America/New_York` aplica los cambios de hora. El servidor debe estar en ejecución durante esas ventanas.

El resultado de cada intento se guarda en `.atlas-local/schedule.json`. Los procesos del frontend que usan la misma carpeta comparten el bloqueo y ese registro, incluso después de reiniciar. Una falla de escritura se informa en la consola y la web sigue atendiendo con el último catálogo legible. Los nuevos datos quedan disponibles en la siguiente petición al índice o a una ficha.

### Procedencia y cobertura

El importador inicial de Atlas usaba `/downloads/catalogo.json`, la misma ruta raíz que el servicio de aprobaciones de Quotes en este checkout. El sincronizador de Atlas sigue la descarga que enlaza su biblioteca pública bajo `/company/florida-product-approvals/downloads/catalogo.json`. Quotes mantiene su origen y filtra la lista `approvals` según los sistemas de la cotización. Atlas valida las tres listas `approvals`, `pending` y `excluded`, los anexos, las evidencias de los PDF y las publicaciones del fabricante. [Biblioteca de origen](https://authentic-aprobaciones-eco-novo.anthony08540.chatgpt.site/company/florida-product-approvals/) · [Descarga de Atlas](https://authentic-aprobaciones-eco-novo.anthony08540.chatgpt.site/company/florida-product-approvals/downloads/catalogo.json) · [Feed raíz usado por Quotes](https://authentic-aprobaciones-eco-novo.anthony08540.chatgpt.site/downloads/catalogo.json)

El 10 de diciembre de 2026, las dos descargas contenían 3.545.161 bytes y tenían la misma huella SHA-256, `e24eceba8cb82799fa1ffbb0e2fcad95e8ecb74f4cdc27b6114a7cd9406906af`. Esa coincidencia corresponde a las descargas de ese día. En cada actualización se contrasta la cobertura del catálogo público de Atlas con su propia revisión activa.

El importador contrasta el esquema, los conteos declarados y las identidades con la **última revisión activa**. Comprueba que continúen las marcas, series, números, ediciones, referencias y cobertura documental anteriores. Un JSON válido puede estar incompleto aun si sus propios totales cuadran. Un expediente puede cambiar de estado, incorporar otra revisión o aparecer en más de una edición. Cada fila nueva debe poder identificarse y asociarse. Las referencias que el origen declara sin correspondencia conservan ese estado. Un conflicto de identidad, pérdida de cobertura o documento sin evidencia detiene la activación e informa del motivo. El cotejo oficial específico de MG-350 conserva la fecha y el expediente de BCIS al recibir datos de origen atrasados.

### Lectura y recuperación

El estado local predeterminado está en `frontend/.atlas-local/`, fuera de Git y del directorio público. El actualizador escribe cada revisión validada en `revisions/` con su huella SHA-256. Después sustituye `active.json` mediante un cambio de nombre atómico. `previous.json` identifica la copia válida anterior cuando ha cambiado el contenido. Un fallo al descargar o validar conserva la revisión y su hora de sincronización. Si la revisión activa resulta ilegible al arrancar, Atlas consulta la anterior y, en última instancia, la [copia inicial incluida](../src/components/company/atlas/data/catalog.json).

Una petición nueva de búsqueda o ficha consulta la revisión activa. Metadatos, resultados y documentos de esa petición proceden de la misma copia, en inglés o español. Next sirve ambos árboles de rutas dinámicamente, incluidas las marcas o series incorporadas después de compilar. Una página ya abierta muestra la actualización al recargar o navegar. El navegador recibe el índice ligero y el HTML de la página solicitada. La fecha del catálogo corresponde al origen. La hora de sincronización corresponde a la última importación local aceptada.

## Indexación de Atlas

Desde Recursos de Company se llega al índice de Atlas y desde sus resultados a cada ficha mediante enlaces HTML. Las versiones inglesa y española del índice y de cada ficha válida admiten indexación. Sus URL canónicas usan HTTPS, `www.authenticevolutionco.com` y rutas sin barra final. Cada página identifica ambas traducciones y señala la inglesa como `x-default`.

En cada petición, `/sitemap.xml` conserva las páginas públicas de Company y añade los dos índices de Atlas y las dos traducciones de cada serie de la revisión activa. Cuando se acepta un catálogo nuevo, las fichas y el sitemap se actualizan con él. Las URL con parámetros, incluidas las búsquedas y la paginación, llevan `noindex, follow` y apuntan a la canónica limpia. Las fichas inexistentes y las áreas privadas quedan fuera del sitemap.

El sitemap omite `lastmod` porque el catálogo aporta una fecha de conjunto y una hora de sincronización, sin una fecha fiable de modificación por ficha. Las reglas de rastreo que pueda servir el proxy se administran en el entorno de despliegue. [Criterios de publicación de Company](company-rollout.md)
