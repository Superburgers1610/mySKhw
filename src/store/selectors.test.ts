import { describe, expect, it } from 'vitest';
import { useAppStore } from './index';
import { MAIN_CLASS_ID } from './demo';
import { roleInClass, selectPostableClasses, selectTeachingClasses } from './selectors';

describe('selectTeachingClasses (desktop "Your classes")', () => {
  it('is empty for a student', () => {
    useAppStore.getState().resetDemo();
    useAppStore.getState().setSignedIn(true);
    expect(selectTeachingClasses(useAppStore.getState())).toEqual([]);
  });

  it('lists the class once the Role Simulator makes the user a teacher, with a student count', () => {
    useAppStore.getState().resetDemo();
    useAppStore.getState().setSignedIn(true);
    useAppStore.setState((s) => ({
      dev: { ...s.dev, roleOverride: { [MAIN_CLASS_ID]: 'CO_TEACHER' } },
    }));
    const s = useAppStore.getState();
    const [main] = selectTeachingClasses(s);
    expect(main?.id).toBe(MAIN_CLASS_ID);
    // Counts students and managers only. The result carries no names (completion privacy).
    expect(main?.students).toBeGreaterThan(0);
    expect(Object.keys(main!).sort()).toEqual(['id', 'name', 'owner', 'students']);
  });

  it('switches the active class', () => {
    useAppStore.getState().setActiveClass('c-other');
    expect(useAppStore.getState().ui.activeClassId).toBe('c-other');
  });
});

describe('selectPostableClasses (form)', () => {
  it('follows can(item.create) per class, including the Role Simulator', () => {
    useAppStore.getState().resetDemo();
    useAppStore.getState().setSignedIn(true);
    const ids = () => selectPostableClasses(useAppStore.getState()).map((c) => c.id);
    const before = ids();
    expect(before).not.toContain(MAIN_CLASS_ID); // Alex is a plain Student there
    useAppStore.getState().setRoleOverride(MAIN_CLASS_ID, 'STUDENT_MANAGER');
    expect(ids()).toEqual(expect.arrayContaining([MAIN_CLASS_ID, ...before]));
    useAppStore.getState().setRoleOverride(MAIN_CLASS_ID, null);
  });
});

describe('roleInClass and archived classes', () => {
  it("gives no role in an archived class, even a teacher's", () => {
    useAppStore.getState().resetDemo();
    useAppStore.getState().setSignedIn(true);
    useAppStore.getState().setRoleOverride(MAIN_CLASS_ID, 'OWNER');
    expect(roleInClass(useAppStore.getState(), MAIN_CLASS_ID)).toBe('OWNER');
    useAppStore.setState((s) => ({
      classes: { ...s.classes, [MAIN_CLASS_ID]: { ...s.classes[MAIN_CLASS_ID]!, archived: true } },
    }));
    expect(roleInClass(useAppStore.getState(), MAIN_CLASS_ID)).toBeNull();
  });
});
