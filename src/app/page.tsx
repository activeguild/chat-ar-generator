import { ProjectList } from '../components/ProjectList/ProjectList';
import styles from './page.module.scss';

export default function Home() {
  return (
    <main className={styles.page}>
      <section className={styles.card}>
        <h1 className={styles.title}>チャットで 360 度 AR を作る</h1>
        <ProjectList />
      </section>
    </main>
  );
}
