# Spec Delta

## Purpose

Define cómo MiColector captura las ventas vendidas de eBay (raw, PSA 10 y PSA 9), distingue el tipo de venta y el precio real de las ofertas aceptadas, y las convierte en el precio de la carta con precisión comparable a 130point.

## ADDED Requirements

### Requirement: Cada venta guarda su identidad y tipo
El sistema SHALL guardar por cada venta de eBay aceptada: número de artículo (cuando la fuente lo da), fecha, título, precio final en US$, precio de lista en US$ si es distinto, y tipo de venta: `subasta`, `compra` (compra directa) u `oferta` (oferta aceptada).

#### Scenario: Venta de subasta
- **WHEN** la extensión envía una tarjeta de vendidas con número de artículo 123456789012, precio "$45.00" y la leyenda de pujas
- **THEN** la venta queda guardada con item 123456789012, tipo `subasta` y precio final 45.00

#### Scenario: Formato viejo de la extensión
- **WHEN** la extensión envía una tarjeta con el formato anterior `[título, precio, leyenda, foto]` sin número de artículo ni tipo
- **THEN** la venta se guarda como antes, sin número de artículo y sin tipo, y la respuesta no da error

### Requirement: Ofertas aceptadas con precio oculto no cuentan en el precio
Cuando una venta es una oferta aceptada y la fuente solo muestra el precio de lista tachado, el sistema SHALL guardarla como `oferta` con precio real desconocido y SHALL excluirla del cálculo del precio de la carta.

#### Scenario: Oferta aceptada en la búsqueda de vendidas
- **WHEN** una tarjeta de vendidas trae el precio $120.00 tachado y la etiqueta "Best offer accepted" (o "Oferta aceptada")
- **THEN** la venta queda como tipo `oferta`, precio de lista 120.00 y precio real desconocido
- **AND** la mediana de la carta se calcula sin esa venta

#### Scenario: Solo hay ofertas ocultas
- **WHEN** las únicas ventas recientes de una carta y grado son ofertas con precio oculto
- **THEN** la carta no recibe precio de eBay para ese grado y su estado queda como pendiente de resolver ofertas, no como "sin ventas"

### Requirement: Resolver el precio real de una oferta
El sistema SHALL aceptar el precio real de una oferta aceptada desde una fuente que lo muestre (Investigación de productos de eBay) y SHALL actualizar esa venta por su número de artículo, pasando a contar en el precio.

#### Scenario: Product Research trae el precio real
- **GIVEN** una venta guardada con item 123456789012, tipo `oferta` y precio oculto, lista 120.00
- **WHEN** la extensión envía desde Product Research el item 123456789012 vendido en 95.00
- **THEN** la venta queda con precio real 95.00, conserva la lista 120.00 y entra a la mediana

#### Scenario: Precio real mayor que la lista
- **WHEN** llega un precio real de oferta mayor que su precio de lista
- **THEN** el sistema lo rechaza y deja la venta como estaba

### Requirement: Unión de ventas sin duplicados
El sistema SHALL unir las ventas nuevas con las guardadas usando el número de artículo cuando ambas lo tienen, y día + precio solo cuando alguna no lo tiene. La misma venta vista en la búsqueda exacta, en relacionados y en Product Research SHALL contar una sola vez.

#### Scenario: Misma venta en dos búsquedas
- **WHEN** el item 123456789012 llega en la búsqueda exacta y otra vez en Product Research
- **THEN** queda una sola venta, con los datos más completos (precio real si alguna fuente lo trae)

### Requirement: Precio de la carta a partir de ventas con precio conocido
El precio de eBay de una carta y grado SHALL ser la mediana de las 3 ventas más recientes con precio final conocido (promedio si solo hay 2), sin contar ofertas ocultas, lotes, otros grados ni otras versiones.

#### Scenario: Oferta resuelta cambia el precio
- **GIVEN** ventas recientes de PSA 10: subasta 100, oferta oculta (lista 150), compra 110, subasta 105
- **WHEN** se calcula el precio
- **THEN** la mediana usa 100, 110 y 105 y da 105

### Requirement: Product Research es opcional y nunca se evade
La lectura desde Investigación de productos de eBay SHALL usarse solo si la cuenta del proyecto tiene acceso. Si eBay pide iniciar sesión, verificación o captcha, o el acceso no existe, la fuente SHALL detenerse y el resto de la corrida SHALL seguir con la búsqueda de vendidas normal.

#### Scenario: La cuenta no tiene Seller Hub
- **WHEN** la extensión abre Product Research y eBay manda a registrarse como vendedor
- **THEN** la extensión lo anota en el registro, apaga esa fuente y sigue con la búsqueda de vendidas

#### Scenario: Captcha en Product Research
- **WHEN** Product Research muestra una verificación
- **THEN** la extensión se detiene sin intentar resolverla, igual que hoy con eBay y PriceCharting

### Requirement: Fila de ofertas por resolver
El sistema SHALL ofrecer a la extensión, con el token de ingesta, una lista de ventas con oferta oculta por resolver, ordenada como la fila de eBay: portafolios, fichas abiertas y luego popularidad.

#### Scenario: Pedir ofertas pendientes
- **WHEN** la extensión pide las ofertas pendientes con un token válido
- **THEN** recibe cartas con su búsqueda, grado, idioma y los números de artículo con precio oculto, portafolios primero

#### Scenario: Token inválido
- **WHEN** se piden las ofertas pendientes con un token equivocado
- **THEN** la API responde 401 y cuenta el intento fallido como en `/ebay/results`
