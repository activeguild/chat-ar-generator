import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type ComponentProps, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { FireworkFields } from './FireworkFields';

type Features = ComponentProps<typeof FireworkFields>['features'];

const onChange = vi.fn();

function Harness({ start }: { start: Features }) {
  const [features, setFeatures] = useState(start);
  return (
    <FireworkFields
      features={features}
      note="確かめ方"
      errorsAt={(path) => (path === 'features.fireworkColors.1' ? ['誤り'] : [])}
      onChange={(patch) => {
        onChange(patch);
        setFeatures({ ...features, ...patch });
      }}
    />
  );
}

const show = (start: Features) => {
  onChange.mockClear();
  render(<Harness start={start} />);
};
const toggle = () => screen.getByRole('checkbox', { name: '花火' });
const mode = () => screen.getByRole('combobox', { name: '花火の色' });
const color = (n: number) => screen.queryByRole('textbox', { name: `花火の色 ${n}` });
const remove = (n: number) => screen.getByRole('button', { name: `花火の色 ${n} を消す` });
const add = () => screen.getByRole('button', { name: '花火の色を足す' });

describe('FireworkFields（docs/specs/firework-colors.md）', () => {
  it('R3: 花火が ON のときだけ色を選べ、始めは 7 色のおまかせ', async () => {
    show({ fireworks: false });
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(screen.queryByText(/確かめ方/)).toBeNull();
    await userEvent.click(toggle());
    expect(onChange).toHaveBeenLastCalledWith({ fireworks: true });
    expect(mode()).toHaveDisplayValue('おまかせ（7 色）');
    expect(color(1)).toBeNull();
    expect(screen.getByText('確かめ方')).toBeInTheDocument();
  });

  it('R3・R5: 「色を選ぶ」で紅白から始まり、「おまかせ」で 7 色に戻る', async () => {
    show({ fireworks: true });
    await userEvent.selectOptions(mode(), '色を選ぶ');
    expect(onChange).toHaveBeenLastCalledWith({ fireworkColors: ['#E60012', '#FFFFFF'] });
    expect(color(1)).toHaveValue('#E60012');
    expect(color(2)).toHaveValue('#FFFFFF');
    expect(color(2)).toHaveAccessibleDescription('誤り');
    expect(
      screen.getByText(
        '色は、上から順に 1 発ずつ入れ替わります。暗い色は夜の景色で、白は明るい景色や白い画像の上で見えにくくなります。確かめ方',
      ),
    ).toBeInTheDocument();
    await userEvent.selectOptions(mode(), 'おまかせ（7 色）');
    expect(onChange).toHaveBeenLastCalledWith({ fireworkColors: [] });
    expect(color(1)).toBeNull();
  });

  it('R3: 色は 1〜3 個。足すと、最後の正しい色から始まる', async () => {
    show({ fireworks: true, fireworkColors: ['#0068B7', '#FF'] });
    await userEvent.click(add());
    expect(onChange).toHaveBeenLastCalledWith({ fireworkColors: ['#0068B7', '#FF', '#0068B7'] });
    expect(add()).toBeDisabled();
    await userEvent.click(remove(2));
    expect(onChange).toHaveBeenLastCalledWith({ fireworkColors: ['#0068B7', '#0068B7'] });
    await userEvent.click(remove(1));
    expect(remove(1)).toBeDisabled();
    expect(add()).toBeEnabled();
  });

  it('正しい色が無いまま足すと、白から始まる', async () => {
    show({ fireworks: true, fireworkColors: ['#FF'] });
    await userEvent.click(add());
    expect(color(2)).toHaveValue('#FFFFFF');
    await userEvent.type(color(1) as HTMLElement, '0000');
    expect(onChange).toHaveBeenLastCalledWith({ fireworkColors: ['#FF0000', '#FFFFFF'] });
  });

  it('R4: OFF にしても選んだ色が残る', async () => {
    show({ fireworks: true, fireworkColors: ['#0068B7'] });
    await userEvent.click(toggle());
    expect(onChange).toHaveBeenLastCalledWith({ fireworks: false });
    expect(color(1)).toBeNull();
    await userEvent.click(toggle());
    expect(color(1)).toHaveValue('#0068B7');
  });

  it('R6: OFF にすると、打っている途中の色だけを捨てる', async () => {
    show({ fireworks: true, fireworkColors: ['#0068B7', '#FF'] });
    await userEvent.click(toggle());
    expect(onChange).toHaveBeenLastCalledWith({ fireworks: false, fireworkColors: ['#0068B7'] });
  });
});
