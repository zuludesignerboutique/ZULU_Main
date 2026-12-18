-- 007_performance_indexes.sql
-- Add indexes to reduce query cost on high-traffic storefront and order routes.
-- Safe to run multiple times (IF NOT EXISTS).

-- Unified products catalog (storefront listings: brand/type/category filters, newest sort)
CREATE INDEX IF NOT EXISTS idx_products_active_brand_type_cat_created
  ON products (is_active, brand, product_type, category, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_products_active_created
  ON products (is_active, created_at DESC);

-- Popular-tag filter (LOWER(tag) = 'popular')
CREATE INDEX IF NOT EXISTS idx_products_active_lower_tag
  ON products (is_active, LOWER(tag));

-- Product gallery lookups (attachImagesToProducts uses IN (...) + ORDER BY)
CREATE INDEX IF NOT EXISTS idx_product_images_product_order
  ON product_images (product_id, display_order, id);

-- Pooboo storefront catalogs
CREATE INDEX IF NOT EXISTS idx_pooboo_products_active_created
  ON pooboo_products (is_active, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_pooboo_products_active_category
  ON pooboo_products (is_active, category);

CREATE INDEX IF NOT EXISTS idx_pooboo_product_images_product_order
  ON pooboo_product_images (product_id, display_order, id);

CREATE INDEX IF NOT EXISTS idx_pooboo_fabrics_active_created
  ON pooboo_fabrics (is_active, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_pooboo_fabrics_active_type
  ON pooboo_fabrics (is_active, fabric_type);

CREATE INDEX IF NOT EXISTS idx_pooboo_fabric_images_product_order
  ON pooboo_fabric_images (product_id, display_order, id);

CREATE INDEX IF NOT EXISTS idx_pooboo_accessories_active_created
  ON pooboo_accessories (is_active, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_pooboo_accessories_active_type
  ON pooboo_accessories (is_active, accessory_type);

CREATE INDEX IF NOT EXISTS idx_pooboo_accessory_images_product_order
  ON pooboo_accessory_images (product_id, display_order, id);

-- Orders (user history and admin listing)
CREATE INDEX IF NOT EXISTS idx_orders_email_created
  ON orders (email, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_orders_status_created
  ON orders (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_order_items_order_id
  ON order_items (order_id);

-- Gallery and categories (small tables but frequently read)
CREATE INDEX IF NOT EXISTS idx_gallery_images_order
  ON gallery_images (display_order, id);

CREATE INDEX IF NOT EXISTS idx_categories_name
  ON categories (name);

CREATE INDEX IF NOT EXISTS idx_subcategories_category_name
  ON subcategories (category_id, name);
