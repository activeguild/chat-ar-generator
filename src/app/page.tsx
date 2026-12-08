import { ProjectList } from '../components/ProjectList/ProjectList';
import styles from './page.module.scss';

export default function Home() {
  return (
    <main className={styles.page}>
      <section className={styles.card}>
        <h1 className={styles.title}>チャットで 360 度 AR を作る</h1>
        <p className={styles.intro}>
          360 度写真を用意して、質問に答えていくだけで、スマホで見られる AR ページができます。
        </p>
        <ProjectList />
      </section>
    </main>
  );
}
