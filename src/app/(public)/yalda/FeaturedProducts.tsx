import ProductCard from "@/components/product";
import { loadFeaturedProducts } from "@/campaigns/featured-products-loader";
import styles from "./night.module.css";

export default async function FeaturedProducts({ skus }: { skus?: string[] }) {
  const products = await loadFeaturedProducts(skus);
  if (!products.length) return null;
  return <section className={styles.featured} aria-labelledby="yalda-featured-title">
    <h2 id="yalda-featured-title">محصولات برگزیده</h2>
    <div className={styles.featuredGrid}>
      {products.map(product => <ProductCard key={product.id} {...product} />)}
    </div>
  </section>;
}
