import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Checkbox } from './Checkbox';
import { Chip } from './Chip';
import { ProgressBar } from './ProgressBar';
import { Segmented } from './Segmented';
import { Switch } from './Switch';

describe('Checkbox', () => {
  it('is a named native checkbox that toggles', () => {
    const onChange = vi.fn();
    render(<Checkbox checked={false} onChange={onChange} label="Worksheet 3" />);
    const box = screen.getByRole('checkbox', { name: 'Worksheet 3' });
    expect(box).not.toBeChecked();
    fireEvent.click(box);
    expect(onChange).toHaveBeenCalledOnce();
  });

  it('takes its name from visible children', () => {
    render(
      <Checkbox checked onChange={() => {}}>
        No due date
      </Checkbox>,
    );
    expect(screen.getByRole('checkbox', { name: 'No due date' })).toBeChecked();
  });
});

describe('Switch', () => {
  it('exposes role=switch with aria-checked and flips on click', () => {
    const onChange = vi.fn();
    render(<Switch checked={false} onChange={onChange} aria-label="Reminders" />);
    const sw = screen.getByRole('switch', { name: 'Reminders' });
    expect(sw).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(sw);
    expect(onChange).toHaveBeenCalledWith(true);
  });
});

describe('Segmented', () => {
  function Harness() {
    const [v, setV] = useState<'month' | 'timetable'>('month');
    return (
      <Segmented
        label="View"
        value={v}
        onChange={setV}
        options={[
          { value: 'month', label: 'Month' },
          { value: 'timetable', label: 'Timetable' },
        ]}
      />
    );
  }

  it('is a radio group with one tab stop and arrow-key selection', () => {
    render(<Harness />);
    expect(screen.getByRole('radiogroup', { name: 'View' })).toBeInTheDocument();
    const month = screen.getByRole('radio', { name: 'Month' });
    const timetable = screen.getByRole('radio', { name: 'Timetable' });
    expect(month).toHaveAttribute('aria-checked', 'true');
    expect(month).toHaveAttribute('tabindex', '0');
    expect(timetable).toHaveAttribute('tabindex', '-1');
    fireEvent.keyDown(month, { key: 'ArrowRight' });
    expect(timetable).toHaveAttribute('aria-checked', 'true');
    expect(timetable).toHaveFocus();
  });
});

describe('Chip', () => {
  it('uses aria-pressed, or aria-checked as a radio', () => {
    render(
      <>
        <Chip pressed>Math</Chip>
        <Chip pressed={false} radio>
          All classes
        </Chip>
      </>,
    );
    expect(screen.getByRole('button', { name: 'Math' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('radio', { name: 'All classes' })).toHaveAttribute(
      'aria-checked',
      'false',
    );
  });
});

describe('ProgressBar', () => {
  it('reports a clamped percentage with its label', () => {
    render(<ProgressBar value={12 / 28} label="12 of 28 done" />);
    const bar = screen.getByRole('progressbar', { name: '12 of 28 done' });
    expect(bar).toHaveAttribute('aria-valuenow', '43');
  });
});
