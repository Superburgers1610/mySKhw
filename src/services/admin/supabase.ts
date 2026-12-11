import type { Json } from '@/types/database';
import * as m from '../data/mappers';
import { createClient } from '../supabase';
import type { AdminClassDetail, AdminService, PlaceResult } from '.';

/** admin_class's answer: the timetable comes as the tables' rows. */
type ClassAnswer = Omit<AdminClassDetail, 'timetable'> & {
  timetable: {
    slots: m.Row<'timetable_slots'>[];
    bells: m.Row<'bell_periods'>[];
    settings: m.Row<'timetable_settings'> | null;
  };
};

/**
 * The admin_* functions and save_timetable. Each checks school_admins itself.
 */
export function createSupabaseAdmin(): AdminService {
  const db = createClient();
  // An error's message is the function's reason ('lastAdmin', …) or Postgres's own text.
  const run = async <T>(
    call: PromiseLike<{ data: unknown; error: { message: string } | null }>,
  ) => {
    const { data, error } = await call;
    if (error) throw new Error(error.message);
    return data as T;
  };
  return {
    amIAdmin: () => run<boolean>(db.rpc('am_i_admin')),
    classes: () => run(db.rpc('admin_classes')),
    classDetail: async (classId) => {
      const c = await run<ClassAnswer | null>(db.rpc('admin_class', { p_class: classId }));
      if (!c) return null;
      const { slots, bells, settings } = c.timetable;
      return {
        ...c,
        timetable: {
          slots: slots.map(m.toSlot),
          bells: m.toBells(bells),
          settings: settings
            ? m.toSettings(settings)
            : { classId, includeSaturday: false, includeSunday: false },
        },
      };
    },
    findPeople: (query) => run(db.rpc('admin_find_people', { p_query: query })),
    settings: () => run(db.rpc('admin_settings')),
    log: (before) => run(db.rpc('admin_log_page', before ? { p_before: before } : {})),
    createClass: (name, schoolYear) =>
      run(db.rpc('admin_create_class', { p_name: name, p_school_year: schoolYear })),
    updateClass: (classId, name, schoolYear) =>
      run(
        db.rpc('admin_update_class', { p_class: classId, p_name: name, p_school_year: schoolYear }),
      ),
    setArchived: (classId, archived) =>
      run(db.rpc('admin_set_archived', { p_class: classId, p_archived: archived })),
    regenerateCode: (classId) => run(db.rpc('admin_regenerate_code', { p_class: classId })),
    setOwner: (classId, userId) =>
      run(db.rpc('admin_set_owner', { p_class: classId, p_user: userId })),
    place: (p) =>
      run<PlaceResult>(
        db.rpc('admin_place', {
          p_email: p.email,
          p_class: p.classId,
          p_role: p.role,
          p_owner: p.owner,
        }),
      ),
    placeMany: (rows) => run(db.rpc('admin_place_many', { p_rows: rows as unknown as Json })),
    removeMember: (classId, userId) =>
      run(db.rpc('admin_remove_member', { p_class: classId, p_user: userId })),
    cancelPlacement: (email, classId) =>
      run(db.rpc('admin_cancel_placement', { p_email: email, p_class: classId })),
    saveSubjects: (classId, subjects, moveTo) =>
      run(
        db.rpc('admin_save_subjects', {
          p_class: classId,
          p_subjects: subjects.map(({ id, name, color, teacherName, room }) => ({
            id,
            name,
            color,
            teacherName: teacherName ?? null,
            room: room ?? null,
          })),
          ...(moveTo ? { p_move_to: moveTo } : {}),
        }),
      ),
    saveTimetable: (classId, timetable) =>
      run(db.rpc('save_timetable', m.fromTimetable(classId, timetable))),
    setAdmin: (email, on) => run(db.rpc('admin_set_admin', { p_email: email, p_on: on })),
    setStaff: (email, on) => run(db.rpc('admin_set_staff', { p_email: email, p_on: on })),
    setStaffPattern: (pattern) => run(db.rpc('admin_set_staff_pattern', { p_pattern: pattern })),
    setDomains: (domains) => run(db.rpc('admin_set_domains', { p_domains: domains })),
  };
}
