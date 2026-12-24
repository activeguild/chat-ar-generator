import { Logo } from '../components/Logo/Logo';
import { ProjectList } from '../components/ProjectList/ProjectList';
import styles from './page.module.scss';

export default function Home() {
  return (
    <main className={styles.page}>
      <div className={styles.content}>
        <h1 className={styles.title}>
          <Logo />
        </h1>
        <ProjectList />
      </div>
    </main>
  );
}
