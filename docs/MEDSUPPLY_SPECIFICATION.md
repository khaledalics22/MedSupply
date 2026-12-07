# MedSupply Functional and Technical Specification

## 1. System Overview

MedSupply is a pharmacist-facing mobile and web application for discovering medicines and health products, comparing seller availability and prices, managing a cart, placing local/mock orders, maintaining favorite stores, and reviewing notifications and profile information.

The application uses local mock data through an IoC-style database abstraction. It is intended to provide a complete interactive product flow without requiring a backend. Screens obtain entities through a shared database service and interact with centralized React state.

The app serves the following primary entity types:

- Specialities
- Stores
- Manufacturers
- Products
- Pharmacies
- Advertisements
- Cart items
- Orders
- Notifications
- User language preferences
- Favorite stores

The specification describes the implementation that should be maintained unless the application requirements are deliberately changed.

## 2. Application Architecture

### 2.1 Architectural Pattern

MedSupply uses a presentation/state/data separation pattern:

1. **Presentation layouts** manage screen composition and user interaction.
2. **Reusable components** present repeated UI concepts such as product cards, headers, search bars, navigation, and category cards.
3. **Central application state** manages cart, orders, notifications, favorites, and language.
4. **Database abstraction** provides mock entity lookup and stock mutation operations.
5. **Utility functions** provide search, sorting, price, stock, and cart rules.
6. **Navigation state** controls main sections and secondary detail layouts.

### 2.2 Database Abstraction

The database is represented by an abstract `Database` interface and implemented by `MockDatabase`.

The service provides:

- Advertisement lookup
- Speciality lookup
- Product lookup and filtering
- Store lookup
- Manufacturer/factory lookup
- Pharmacy lookup
- Seller-owned product filtering
- Available-product filtering
- Cart-item creation
- Stock deduction
- Best-price product retrieval

A singleton container exposes the database implementation to layouts and state providers. The application is therefore designed for a future API-backed implementation without changing every screen directly.

### 2.3 Shared State

`AppStateProvider` is the centralized state owner for:

- Current language
- Cart contents
- Cart quantity
- Cart total
- Notifications
- Unread notification count
- Submitted orders
- Favorite stores

The provider exposes operations for:

- Adding a product
- Increasing or decreasing quantities
- Removing a cart entry
- Creating an order
- Reading notifications
- Adding or removing favorite stores

No product screen owns an independent cart quantity. Quantity is always derived from shared cart state.

### 2.4 Navigation

Navigation is state-driven from the root application component.

Main destinations:

- Home
- Search
- Cart
- Orders
- Profile

Secondary destinations include:

- Notifications
- Checkout
- Category layouts
- Speciality grid and speciality product listing
- Store listing and store details
- Manufacturer listing and manufacturer details
- Product details
- Generic item details

The bottom navigation appears only on main destinations. Header cart access is not used; Cart is reached through the Cart bottom-navigation item.

## 3. Core Data Model

### 3.1 Product

A `Product` is an independently owned entity belonging to exactly one store or manufacturer.

Fields:

- `id`: Unique seller-owned product identifier
- `name`
- `description`
- `image`
- `specialtyId`: Shared speciality classification
- `sellerType`: Store or manufacturer
- `sellerId`: ID of the owning seller
- `manufacturer`
- `manufacturerId`
- `barcode`
- `dosage`
- `packageSize`
- `variant`
- `form`
- `consumerPrice`: Original price before discount
- `discountPercentage`
- `pharmacyPriceAfterDiscount`
- `stockQuantity`
- `isAvailable`

Two seller-owned products may have the same name, dosage, barcode, or description but must have different product IDs and independent seller ownership.

A product does not have a product-category relationship. Categories are navigation/filter concepts over product attributes.

### 3.2 Speciality

A `Speciality` is a shared classification entity.

Fields:

- `id`
- `name`
- `description`
- `image`
- `isActive`

One speciality may classify products owned by several stores and manufacturers. It must not be copied or recreated per seller.

The beauty products section is filtered through a speciality, specifically the speciality identified by `beauty`.

### 3.3 Store

A `Store` represents a pharmacy/store seller.

Fields:

- `id`
- `type`
- `name`
- `description`
- `image`
- `address`
- `location`
- `phone`
- `openHours`
- `rating`

A store owns its own products. Products are retrieved with `getProductsByStore(storeId)`.

### 3.4 Manufacturer

A `Manufacturer` represents a manufacturing seller.

Fields:

- `id`
- `type`
- `name`
- `description`
- `image`
- `location`
- `phone`
- `certification`
- `productionCapacity`

A manufacturer owns independent products retrieved with `getProductsByManufacturer(manufacturerId)`.

### 3.5 Producer Relationship

Both stores and manufacturers implement the shared producer shape but remain separate seller types.

A product seller relationship is stored directly on the product:

- `sellerType`
- `sellerId`

This prevents store and manufacturer identities from being combined and prevents products from being shared.

### 3.6 Cart Item

A `CartItem` is a historical/current purchase snapshot for a seller-owned product.

Fields:

- `id`
- `sellerType`
- `sellerId`
- `sellerName`
- `productId`
- `quantity`
- `unitPrice`
- `discountPercentage`
- `productName`
- `packageSize`
- `variant`
- `dosage`
- `product`
- Seller-specific store/manufacturer object

Cart identity is the seller-owned product ID. The same real-world product from a second seller is a separate entry because its product ID differs.

### 3.7 Order

An `Order` preserves a seller-specific historical snapshot.

Fields:

- `id`
- `sellerType`
- `sellerId`
- `sellerName`
- `items`
- `totalItems`
- `totalDiscount`
- `totalPrice`
- `status`
- `createdAt`
- `deliveredAt`

An order line snapshot stores:

- Product ID
- Product name
- Dosage
- Package size
- Variant
- Seller ID/name
- Unit price
- Discount
- Quantity
- Line total

### 3.8 Advertisement

Advertisements are data-driven and contain:

- `id`
- `title`
- `description`
- `image`
- `backgroundColor`
- `sortOrder`

Advertisements may be sorted by their order field.

### 3.9 Notifications

Notifications contain:

- `id`
- `title`
- `message`
- `read` status
- `createdAt`

Unread notifications are derived from notification state and displayed through the notification badge.

## 4. Price and Discount Rules

The purchase price is derived from the product itself.

- `consumerPrice` is the original price before discount.
- `discountPercentage` is deducted from the consumer price.
- `pharmacyPriceAfterDiscount` is the purchase price.

The price calculation is:

`discountAmount = consumerPrice × discountPercentage / 100`

`pharmacyPriceAfterDiscount = consumerPrice - discountAmount`

The mock database calculates pharmacy price using integer cents and rounds consistently.

Cart totals derive from:

`cartLineTotal = unitPrice × quantity`

`cartTotal = sum of all cartLineTotal values`

## 5. Stock and Availability

Each seller-owned product contains:

- `stockQuantity`
- `isAvailable`

A product is purchasable only when:

- `isAvailable` is true
- `stockQuantity` is greater than zero

The quantity controls must enforce the stock limit:

- Adding to an empty cart creates one line if stock is available.
- Adding the same product increments its existing line.
- Incrementing cannot exceed `stockQuantity`.
- Decreasing quantity to zero removes the cart line.
- Checkout validates every cart line against current stock and availability.
- Stock is deducted only after the complete checkout validation succeeds.

No stock is deducted when an item is merely added or increased in the cart.

## 6. Main Navigation

### 6.1 Bottom Navigation

The five main destinations are:

- Home
- Search
- Cart
- Orders
- Profile

The bottom navigation remains visible on main destinations. It is hidden on selected secondary/category/detail flows.

The Cart badge reflects the total cart quantity. Header title bars do not provide cart access.

### 6.2 Home

Home contains:

- Application header
- Language control
- Notifications entry point
- Search entry
- Advertisement carousel
- Category grid

The category grid provides:

- Best Prices
- Specialities
- Manufacturers
- Stores
- Beauty Products

### 6.3 Search

Global search can match products, stores, and manufacturers.

For products, search checks:

- Name
- Description
- Dosage
- Package size

For stores, search checks:

- Name
- Description
- Address
- Phone

For manufacturers, search checks:

- Name
- Description
- Phone

Search is partial and case-insensitive.

Entity filters can be combined with the active search query.

Sorting options include:

- No sort, preserving natural/default result order
- Higher discount

Product results use the fixed product-card presentation and include cart controls. Store/manufacturer results use a compact seller result card with available product count and seller information.

### 6.4 Cart

The Cart page lists exact seller-owned product identities and quantities.

It provides:

- Remove item
- Decrease quantity
- Increase quantity
- Quantity stock limiting
- Cart total
- Checkout access
- Add Items action when empty

Cart entries are keyed by product ID so identical products from different sellers remain separate.

### 6.5 Orders

The Orders page separates pending and delivered records.

Each order displays:

- Order ID
- Seller name
- Creation date
- Number of items
- Total price
- Status

Store orders remain store-specific.

Manufacturer items are grouped separately when needed according to their manufacturer identity. Historical order lines retain product, strength, package, seller, unit price, discount, quantity, and line total values.

### 6.6 Profile

Profile displays:

- User summary information
- Favorite stores

Favorites are stored centrally and remain synchronized with store details.

## 7. Category and Product Features

### 7.1 Best Prices

Best Prices compares all available seller-owned products.

It:

- Filters unavailable or out-of-stock products
- Sorts by pharmacy purchase price or discount
- Preserves seller identity
- Does not merge equal product names
- Opens Product Details when the product area is selected
- Supports cart add and quantity controls

### 7.2 Specialities

The Specialities page displays a grid of shared speciality entities.

Selecting a speciality opens a dedicated product list containing all independent seller-owned products assigned to that speciality.

Cosmetics is represented by the shared `beauty` speciality rather than a category relationship on the Product model.

### 7.3 Stores

The Stores page provides a grid/list of Store entities.

Selecting a store opens Store Details, which contains:

- Store identity and information
- Favorite toggle
- Product tab
- Pending orders tab
- Delivered/my orders tab
- Store-scoped product search
- Store-owned product cards
- Cart quantity controls

Store search is dynamically scoped to products owned by the selected store.

### 7.4 Manufacturers

The Manufacturers page provides a grid/list of Manufacturer entities.

Selecting a manufacturer opens Manufacturer Details, which contains:

- Manufacturer identity and information
- Certification and production information
- Manufacturer-scoped product search
- Manufacturer-owned product cards
- Cart quantity controls

### 7.5 Beauty Products

Beauty Products is a filtered product listing based on the `beauty` speciality.

It displays the normal fixed product-card format and supports product details and cart operations.

### 7.6 Product Details

Product Details displays:

- Product image
- Name
- Description
- Manufacturer name
- Dosage
- Package size
- Variant, if present
- Seller name
- Consumer price
- Discount
- Pharmacy price
- Stock availability
- Cart quantity controls

Each Product Details screen is loaded by product ID. If an ID is missing or invalid, a not-found state is displayed.

## 8. Checkout and Order Submission

Checkout validates the complete cart before creating orders.

Validation checks:

- Cart is not empty
- Every product still exists
- Product is available
- Stock quantity is sufficient for the requested quantity
- Current price information is valid

On successful validation:

1. Stock is deducted once for every cart line.
2. Historical order records are generated.
3. Cart items are cleared.
4. The application opens or returns to the main flow.

No stock is deducted on failed or incomplete checkout.

No real payment or external order backend is simulated as completed. Mock checkout represents a local order submission.

## 9. Data Integrity

The database layer enforces ownership consistency:

- Each product ID is unique within the data source.
- Store-owned products reference the Store seller type and store ID.
- Manufacturer-owned products reference the Manufacturer seller type and manufacturer ID.
- Cart creation verifies product/seller ownership.
- Checkout verifies stock and availability.
- Cart quantities cannot become negative.
- Quantities above stock cannot be submitted or retained.
- Order lines preserve immutable snapshots of historical purchase data.

## 10. Search Utility

Search behavior is centralized through a reusable utility.

Rules:

- Trim the query
- Convert to lowercase
- Match partial strings
- Preserve natural/default order when No Sort is selected
- Combine search with entity type filters
- Search direct product fields
- Search store/manufacturer identity fields
- Return an empty state when no results match

## 11. Mock Data and Extensibility

Mock data currently includes:

- Multiple specialities
- Multiple stores
- Multiple manufacturers
- Store-owned and manufacturer-owned products
- Beauty products
- Medical, supplement, dental, ophthalmic, herbal, and general products
- Various prices, discounts, stock quantities, package sizes, and availability states
- Advertisements
- Initial notifications
- Initial favorite-store state

The database contract is designed to be replaceable with API-backed implementations later.

## 12. Current Implementation Limitations

- Data is local and in-memory; it resets depending on application lifecycle.
- Persistence is not comprehensive for cart, stock, language, and orders.
- Orders and checkout are local mock operations.
- Manufacturer order grouping behavior is seller-specific rather than combined across manufacturers.
- No real payment provider is used.
- Bottom navigation scrolling hide/reappear behavior is not required to be stateful in the current implementation.
- Search sorting currently supports no-sort, lower price, and higher discount according to active layout configuration.

## 13. Functional Acceptance Summary

The application should satisfy the following outcomes:

- Home navigation exposes the five required business sections.
- Speciality, store, manufacturer, and beauty filters return correct product sets.
- Store/manufacturer products remain independent.
- Product details retain seller and stock identity.
- Best Prices includes available seller-owned products without merging duplicate names.
- Search works across products and seller entities.
- Cart quantities remain synchronized and stock-limited.
- Checkout validates stock before deduction.
- Historical orders preserve purchase information.
- Header cart access is absent; Cart is reached through bottom navigation.
- Existing main functionality remains accessible through the application state and navigation system.
