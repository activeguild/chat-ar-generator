import { HealthStatus } from '../components/HealthStatus/HealthStatus';
import styles from './page.module.scss';

export default function Home() {
  return (
    <main className={styles.page}>
      <section className={styles.card}>
        <h1 className={styles.title}>ar-studio</h1>
        <HealthStatus />
      </section>
    </main>
  );
}
