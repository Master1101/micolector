# Spec Delta

## Purpose

Define qué ve el usuario en la ficha de una carta sobre sus últimas ventas de eBay: el tipo de cada venta y el precio real o desconocido de las ofertas aceptadas.

## ADDED Requirements

### Requirement: Tipo de venta visible
La lista de Últimas ventas de la ficha SHALL mostrar junto a cada venta su tipo (Subasta, Compra u Oferta) cuando se conoce, con texto traducido al idioma del sitio.

#### Scenario: Venta de subasta en inglés
- **WHEN** un usuario con el sitio en inglés abre una ficha con una venta de tipo `subasta`
- **THEN** la venta muestra fecha, precio y la etiqueta "Auction"

#### Scenario: Venta sin tipo
- **WHEN** una venta guardada antes de este cambio no tiene tipo
- **THEN** se muestra solo fecha y precio, como hoy

### Requirement: Ofertas aceptadas en la ficha
Una venta de tipo `oferta` SHALL mostrar su precio real si se conoce. Si el precio es desconocido SHALL mostrar el precio de lista tachado con la nota "precio oculto" y SHALL indicar que no cuenta en el precio.

#### Scenario: Oferta resuelta
- **WHEN** la ficha muestra una oferta con precio real 95 y lista 120
- **THEN** se ve 95 como precio, con la etiqueta Oferta y la lista 120 tachada

#### Scenario: Oferta con precio oculto
- **WHEN** la ficha muestra una oferta sin precio real y lista 150
- **THEN** se ve 150 tachado con "precio oculto" y un aviso de que no se usa para el precio
