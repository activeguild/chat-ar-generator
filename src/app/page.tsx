import Image from 'next/image';
import { ProjectList } from '../components/ProjectList/ProjectList';
import styles from './page.module.scss';

export default function Home() {
  return (
    <main className={styles.page}>
      <div className={styles.content}>
        {/* 何のページかを、ロゴの代わりの文で読み上げにも伝える */}
        <h1 className={styles.title}>
          <Image
            className={styles.logo}
            src="/logo.png"
            alt="Chat de AR チャットで AR を作る"
            width={460}
            height={162}
            loading="eager"
          />
        </h1>
        <ProjectList />
      </div>
    </main>
  );
}
