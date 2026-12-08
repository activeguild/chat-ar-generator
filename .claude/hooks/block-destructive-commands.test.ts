// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { currentBranch, findViolation } from './block-destructive-commands.ts';

vi.mock('node:fs');
vi.mock('node:child_process');

const VERCEL = 'vercel の操作のうち、手元から実行してよいのは';

const input = (command: unknown) => JSON.stringify({ tool_input: { command } });

async function load(stdin = '{}') {
  vi.resetModules();
  vi.mocked(readFileSync).mockReturnValue(stdin);
  return import('./block-destructive-commands.ts');
}

describe('block-destructive-commands', () => {
  beforeEach(() => {
    process.exitCode = undefined;
    vi.mocked(execFileSync).mockReset();
  });

  describe('findViolation', () => {
    const onFeature = () => 'feature/x';

    it.each([
      ['git push origin main', 'main への直接 push'],
      ['git push origin master', 'master への直接 push'],
      ['git push origin HEAD:main', 'main への直接 push'],
      ['git push origin "main"', 'main への直接 push'],
      ['(git push origin main)', 'main への直接 push'],
      ['echo $(git push origin main)', 'main への直接 push'],
      ['echo `git push origin main`', 'main への直接 push'],
      ['git status | git push origin main', 'main への直接 push'],
      ["git push origin 'HEAD:main'", 'main への直接 push'],
      ['git push origin feat:refs/heads/main', 'main への直接 push'],
      ['git push origin refs/heads/main', 'main への直接 push'],
      ['git push -u origin feat main', 'main への直接 push'],
      ['git -C /repo push origin main', 'main への直接 push'],
      ['git -c a=b --no-pager push origin main', 'main への直接 push'],
      ['git add . && git push origin main', 'main への直接 push'],
      ['git add . || git push origin main', 'main への直接 push'],
      ['git add .; git push origin main', 'main への直接 push'],
      ['git add .\ngit push origin main', 'main への直接 push'],
      ['git  push  origin  main', 'main への直接 push'],
      ['env git push origin main', 'main への直接 push'],
      ['git --git-dir /repo/.git push origin main', 'main への直接 push'],
      ['git --work-tree /repo push origin main', 'main への直接 push'],
      ['git --namespace ns push origin main', 'main への直接 push'],
      ['git push -f origin feat', 'force push は禁止'],
      ['git push origin feat --force', 'force push は禁止'],
      ['git push origin +feat', '+refspec による force push'],
      ['git reset --hard HEAD~1', 'git reset --hard は禁止'],
      ['git  reset   --hard', 'git reset --hard は禁止'],
      ['rm -rf /', 'rm -r は禁止'],
      ['rm -rf / ', 'rm -r は禁止'],
      ['rm -rf ~', 'rm -r は禁止'],
      ['rm -rf ~/', 'rm -r は禁止'],
      ['rm -rf .', 'rm -r は禁止'],
      ['rm -rf ./', 'rm -r は禁止'],
      ['rm -rf *', 'rm -r は禁止'],
      ['rm -r . && ls', 'rm -r は禁止'],
      ['rm -fr .', 'rm -r は禁止'],
      ['rm  -rf  .', 'rm -r は禁止'],
      ['rm -r -f /', 'rm -r は禁止'],
      ['rm -f -r .', 'rm -r は禁止'],
      ['rm -R ~', 'rm -r は禁止'],
      ['rm --recursive --force /', 'rm -r は禁止'],
      ['rm -rf /*', 'rm -r は禁止'],
      ['rm -rf ~/*', 'rm -r は禁止'],
      ['rm -rf ./*', 'rm -r は禁止'],
      ['/bin/rm -rf /', 'rm -r は禁止'],
      ['ls && rm -rf /', 'rm -r は禁止'],
      ['ls; rm -rf .', 'rm -r は禁止'],
      ['ls | rm -rf *', 'rm -r は禁止'],
      ['echo $(rm -rf /)', 'rm -r は禁止'],
      ['echo `rm -rf /`', 'rm -r は禁止'],
      ['(rm -rf /)', 'rm -r は禁止'],
      ['ls\nrm -rf /', 'rm -r は禁止'],
      ['bash -c "rm -rf /"', 'rm -r は禁止'],
      ["sh -c 'cd x && rm -rf .'", 'rm -r は禁止'],
      ['echo a|rm -rf /', 'rm -r は禁止'],
      ['xargs rm -rf /', 'rm -r は禁止'],
      ['sudo rm -rf /', 'rm -r は禁止'],
      ['command rm -rf .', 'rm -r は禁止'],
      ['exec rm -rf /', 'rm -r は禁止'],
      ['nice rm -rf /', 'rm -r は禁止'],
      ['zsh -c rm -rf /', 'rm -r は禁止'],
      ['bash -c rm -rf /', 'rm -r は禁止'],
      ['sudo -c rm -rf /', 'sudo は禁止'],
      ['env FOO=1 rm -rf .', 'rm -r は禁止'],
      ['FOO=1 rm -rf /', 'rm -r は禁止'],
      ['time rm -r ~', 'rm -r は禁止'],
      ['nohup rm -rf *', 'rm -r は禁止'],
      ['sh -c rm -rf /', 'rm -r は禁止'],
      ['sudo rm x', 'sudo は禁止'],
      ['ls && sudo ls', 'sudo は禁止'],
      ['ls; sudo ls', 'sudo は禁止'],
      ['ls;sudo ls', 'sudo は禁止'],
      ['ls;  sudo ls', 'sudo は禁止'],
      ['ls | sudo tee x', 'sudo は禁止'],
      ['ls\nsudo ls', 'sudo は禁止'],
      ['ls\n  sudo ls', 'sudo は禁止'],
      ['(sudo ls)', 'sudo は禁止'],
      ['echo $(sudo ls)', 'sudo は禁止'],
      ['echo `sudo ls`', 'sudo は禁止'],
      ['time sudo ls', 'sudo は禁止'],
      ['env sudo ls', 'sudo は禁止'],
      ['nohup sudo ls', 'sudo は禁止'],
      ['ls | xargs sudo rm', 'sudo は禁止'],
      ['/usr/bin/sudo ls', 'sudo は禁止'],
      ['vercel', VERCEL],
      ['vercel --prod', VERCEL],
      ['vercel deploy', VERCEL],
      ['pnpm exec vercel deploy --prebuilt --prod', VERCEL],
      ['npx vercel deploy', VERCEL],
      ['pnpm vercel deploy', VERCEL],
      ['pnpm dlx vercel promote https://x.vercel.app', VERCEL],
      ['./node_modules/.bin/vercel rollback', VERCEL],
      ['vc deploy', VERCEL],
      ['vercel --token t deploy', VERCEL],
      ['vercel -t t --scope team deploy', VERCEL],
      ['vercel --cwd . alias set a b', VERCEL],
      ['vercel --local-config x.json -A y.json remove x', VERCEL],
      ['vercel --global-config d -Q d -S s -T t redeploy x', VERCEL],
      ['vercel --team t rm x', VERCEL],
      ['vercel env add FOO production', VERCEL],
      ['vercel env rm FOO', VERCEL],
      ['vercel env', VERCEL],
      ['vercel domains rm example.com', VERCEL],
      ['vercel project rm ar-studio', VERCEL],
      ['vercel link --yes', VERCEL],
      ['VERCEL_TOKEN=x vercel deploy', VERCEL],
      ['env vercel deploy', VERCEL],
      ['pnpm build && vercel deploy', VERCEL],
      ['pnpm build || vercel deploy', VERCEL],
      ['pnpm build; vercel deploy', VERCEL],
      ['pnpm build\nvercel deploy', VERCEL],
      ['echo $(vercel deploy)', VERCEL],
      ['echo `vercel deploy`', VERCEL],
      ['(vercel deploy)', VERCEL],
      ['ls | xargs vercel rm', VERCEL],
      ['"vercel" deploy', VERCEL],
      ["vercel 'deploy'", VERCEL],
      ['vercel \\\n  deploy', VERCEL],
      ['vercel build && vercel deploy --prebuilt', VERCEL],
      ['yarn vercel deploy', VERCEL],
      ['pnpm dlx vercel@66.6.0 deploy --prebuilt', VERCEL],
      ['npx vercel@latest promote x', VERCEL],
      ['bunx vercel deploy', VERCEL],
      ['time vercel deploy', VERCEL],
      ['nohup vercel deploy', VERCEL],
      ['echo x | vercel deploy', VERCEL],
      ['vercel rm list', VERCEL],
      ['vercel deploy ls', VERCEL],
    ])('%s を止める', (command, reason) => {
      expect(findViolation(input(command), onFeature)).toContain(reason);
    });

    // 止めた理由だけでなく、エージェントが元の作業に戻れるよう代わりのやり方を伝える
    it.each([
      ['git push origin main', '作業ブランチへ push して PR を作ってください'],
      ['git push -f origin feat', '--force-with-lease'],
      ['git push origin +feat', '--force-with-lease'],
      ['git reset --hard HEAD~1', 'git stash'],
      ['git reset --hard HEAD~1', 'git checkout -- <file>'],
      ['rm -rf .', '消すディレクトリを名前で指定'],
      ['sudo ls', 'Grep ツール'],
      ['vercel deploy', 'ローカルで検証します'],
      ['vercel deploy', 'スクリプトをファイルに書いてから実行'],
      ['vercel env add FOO', 'ユーザーに依頼'],
    ])('%s を止めたときは代わりのやり方（%s）を伝える', (command, hint) => {
      expect(findViolation(input(command), onFeature)).toContain(hint);
    });

    it.each([
      'git push -u origin feature/x',
      'git push origin develop',
      'git push origin feature/domain-fix',
      'git push origin feature/main-menu',
      'git push origin mainline',
      'git push origin mrefs/heads/ain',
      'push origin main',
      'git push --force-with-lease origin feat',
      'git -C /repo push -u origin feat',
      'git push',
      'git stash push -m main',
      'git status',
      'git log --oneline main',
      'echo push main',
      'git reset --soft HEAD~1',
      'rm -rf dist',
      'rm -r dist build',
      'rm file.txt .',
      'rm --force .',
      'ls -r /',
      'farm -rf /',
      'rm -rf node_modules && ls /',
      'echo rm',
      'echo -r / rm',
      'bash x.sh rm -rf /',
      'git rm -r --cached .',
      'git rm -r --cached *',
      'git -C /repo rm -r --cached .',
      'rm -r1 /',
      'rm -f .',
      'echo visudo x',
      'cat /etc/sudoers',
      'echo pseudo x',
      'ls sudo-logs',
      'pnpm test',
      'vercel dev',
      'pnpm exec vercel build',
      'pnpm exec vercel build --prod',
      'vercel pull --yes --environment=preview',
      'vercel env pull .env.local',
      'vercel env ls',
      'vercel env list',
      'vercel ls',
      'vercel list',
      'vercel inspect https://x.vercel.app',
      'vercel logs https://x.vercel.app',
      'vercel whoami',
      'vercel help',
      'vercel --token t --scope s inspect x',
      'vercel --cwd deploy build',
      'grep -rn vercel .',
      'cat vercel.json',
      'echo vercel deploy は禁止',
      'pnpm add -D vercel',
      'ls node_modules/.bin/vercel',
      'rm -rf .vercel',
      // 値を取るオプションの値を、サブコマンドと取り違えない
      'vercel -t deploy inspect x',
      'vercel --token deploy inspect x',
      'vercel -S deploy inspect x',
      'vercel --scope deploy inspect x',
      'vercel --team deploy inspect x',
      'vercel -T deploy inspect x',
      'vercel --cwd deploy inspect x',
      'vercel --local-config deploy inspect x',
      'vercel -A deploy inspect x',
      'vercel --global-config deploy inspect x',
      'vercel -Q deploy inspect x',
      // 値を取らないオプションは読み飛ばす
      'vercel --debug inspect x',
      'vercel  inspect x',
      'vercel \\\n  inspect x',
      // 単語の一部・引数としての vercel は止めない
      'myvercel deploy',
      'vercel-foo deploy',
      'vercel@ deploy',
      'pnpm dlx vercel@66.6.0 build --prod',
      'echo --x=1 vercel deploy',
    ])('%s は通す', (command) => {
      expect(findViolation(input(command), onFeature)).toBeNull();
    });

    it('push 先を省略したときは現在のブランチで判定する', () => {
      expect(findViolation(input('git push'), () => 'main')).toContain('main への直接 push');
      expect(findViolation(input('git push origin'), () => 'master')).toContain(
        'master への直接 push',
      );
      expect(findViolation(input('git push -u origin'), () => 'main')).toContain(
        'main への直接 push',
      );
      expect(findViolation(input('git push origin '), () => 'main')).toContain(
        'main への直接 push',
      );
      expect(findViolation(input('git push -u origin'), () => 'feature/x')).toBeNull();
    });

    it('既定では git から現在のブランチを取得する', () => {
      vi.mocked(execFileSync).mockReturnValue('main\n');

      expect(findViolation(input('git push'))).toContain('main への直接 push');
      expect(execFileSync).toHaveBeenCalledWith('git', ['branch', '--show-current'], {
        encoding: 'utf8',
      });
    });

    it('ブランチを取得できないときは push 先不明として通す', () => {
      vi.mocked(execFileSync).mockImplementation(() => {
        throw new Error('not a git repository');
      });

      expect(currentBranch()).toBe('');
      expect(findViolation(input('git push'))).toBeNull();
    });

    it.each([
      ['JSON でない', 'not json'],
      ['null', 'null'],
      ['tool_input が無い', '{}'],
      ['command が無い', '{"tool_input":{}}'],
      ['command が文字列でない', input(['git push origin main'])],
    ])('入力が想定外（%s）なら通す', (_name, stdin) => {
      expect(findViolation(stdin, () => 'main')).toBeNull();
    });
  });

  describe('フックとしての実行', () => {
    it('違反があれば理由を stderr に出して exit 2 にする', async () => {
      const stderr = vi.spyOn(process.stderr, 'write').mockReturnValue(true);

      await load(input('git reset --hard'));

      expect(readFileSync).toHaveBeenCalledWith(0, 'utf8');
      expect(stderr).toHaveBeenCalledWith(
        'git reset --hard は禁止されています。変更を退避するなら git stash、ファイルを戻すなら git checkout -- <file> を使ってください。\n',
      );
      expect(process.exitCode).toBe(2);
    });

    it('違反が無ければ何も出さず exit 0 のままにする', async () => {
      const stderr = vi.spyOn(process.stderr, 'write').mockReturnValue(true);

      await load(input('pnpm test'));

      expect(stderr).not.toHaveBeenCalled();
      expect(process.exitCode).toBeUndefined();
    });
  });
});
