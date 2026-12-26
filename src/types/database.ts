export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never;
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      graphql: {
        Args: { extensions?: Json; operationName?: string; query?: string; variables?: Json };
        Returns: Json;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
  public: {
    Tables: {
      app_config: {
        Row: {
          allow_password_signups: boolean;
          allowed_domains: string[];
          id: boolean;
          staff_email_pattern: string | null;
          updated_at: string;
        };
        Insert: {
          allow_password_signups?: boolean;
          allowed_domains: string[];
          id?: boolean;
          staff_email_pattern?: string | null;
          updated_at?: string;
        };
        Update: {
          allow_password_signups?: boolean;
          allowed_domains?: string[];
          id?: boolean;
          staff_email_pattern?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      assignment_history: {
        Row: {
          assignment_id: string;
          changed_at: string;
          changed_by: string | null;
          id: number;
          new_row: Json | null;
          old_row: Json | null;
        };
        Insert: {
          assignment_id: string;
          changed_at?: string;
          changed_by?: string | null;
          id?: never;
          new_row?: Json | null;
          old_row?: Json | null;
        };
        Update: {
          assignment_id?: string;
          changed_at?: string;
          changed_by?: string | null;
          id?: never;
          new_row?: Json | null;
          old_row?: Json | null;
        };
        Relationships: [
          {
            foreignKeyName: 'assignment_history_assignment_id_fkey';
            columns: ['assignment_id'];
            isOneToOne: false;
            referencedRelation: 'assignments';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'assignment_history_changed_by_fkey';
            columns: ['changed_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      assignment_stats: {
        Row: {
          assignment_id: string;
          class_id: string;
          completion_count: number;
        };
        Insert: {
          assignment_id: string;
          class_id: string;
          completion_count?: number;
        };
        Update: {
          assignment_id?: string;
          class_id?: string;
          completion_count?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'assignment_stats_assignment_id_fkey';
            columns: ['assignment_id'];
            isOneToOne: true;
            referencedRelation: 'assignments';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'assignment_stats_class_id_fkey';
            columns: ['class_id'];
            isOneToOne: false;
            referencedRelation: 'classes';
            referencedColumns: ['id'];
          },
        ];
      };
      assignments: {
        Row: {
          class_id: string;
          created_at: string;
          created_by: string | null;
          deleted_at: string | null;
          description: string | null;
          due_on: string | null;
          due_time: string | null;
          end_time: string | null;
          id: string;
          location: string | null;
          pinned: boolean;
          subject_id: string | null;
          title: string;
          type: Database['public']['Enums']['item_type'];
          updated_at: string;
          updated_by: string | null;
          workload: number | null;
        };
        Insert: {
          class_id: string;
          created_at?: string;
          created_by?: string | null;
          deleted_at?: string | null;
          description?: string | null;
          due_on?: string | null;
          due_time?: string | null;
          end_time?: string | null;
          id?: string;
          location?: string | null;
          pinned?: boolean;
          subject_id?: string | null;
          title: string;
          type: Database['public']['Enums']['item_type'];
          updated_at?: string;
          updated_by?: string | null;
          workload?: number | null;
        };
        Update: {
          class_id?: string;
          created_at?: string;
          created_by?: string | null;
          deleted_at?: string | null;
          description?: string | null;
          due_on?: string | null;
          due_time?: string | null;
          end_time?: string | null;
          id?: string;
          location?: string | null;
          pinned?: boolean;
          subject_id?: string | null;
          title?: string;
          type?: Database['public']['Enums']['item_type'];
          updated_at?: string;
          updated_by?: string | null;
          workload?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: 'assignments_class_id_fkey';
            columns: ['class_id'];
            isOneToOne: false;
            referencedRelation: 'classes';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'assignments_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'assignments_subject_id_fkey';
            columns: ['subject_id'];
            isOneToOne: false;
            referencedRelation: 'subjects';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'assignments_updated_by_fkey';
            columns: ['updated_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      bell_periods: {
        Row: {
          class_id: string;
          ends: string;
          id: string;
          label: string | null;
          period_number: number | null;
          sort_order: number;
          starts: string;
        };
        Insert: {
          class_id: string;
          ends: string;
          id?: string;
          label?: string | null;
          period_number?: number | null;
          sort_order: number;
          starts: string;
        };
        Update: {
          class_id?: string;
          ends?: string;
          id?: string;
          label?: string | null;
          period_number?: number | null;
          sort_order?: number;
          starts?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'bell_periods_class_id_fkey';
            columns: ['class_id'];
            isOneToOne: false;
            referencedRelation: 'classes';
            referencedColumns: ['id'];
          },
        ];
      };
      calendar_sync_queue: {
        Row: {
          attempts: number;
          enqueued_at: string;
          next_attempt_at: string;
          source_id: string;
          source_type: string;
          user_id: string;
        };
        Insert: {
          attempts?: number;
          enqueued_at?: string;
          next_attempt_at?: string;
          source_id: string;
          source_type: string;
          user_id: string;
        };
        Update: {
          attempts?: number;
          enqueued_at?: string;
          next_attempt_at?: string;
          source_id?: string;
          source_type?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'calendar_sync_queue_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      calendar_tokens: {
        Row: {
          created_at: string;
          include_announcements: boolean;
          include_events: boolean;
          include_personal: boolean;
          last_fetched_at: string | null;
          token: string | null;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          include_announcements?: boolean;
          include_events?: boolean;
          include_personal?: boolean;
          last_fetched_at?: string | null;
          token?: string | null;
          user_id: string;
        };
        Update: {
          created_at?: string;
          include_announcements?: boolean;
          include_events?: boolean;
          include_personal?: boolean;
          last_fetched_at?: string | null;
          token?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'calendar_tokens_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: true;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      classes: {
        Row: {
          archived: boolean;
          archived_at: string | null;
          code: string;
          created_at: string;
          created_by: string | null;
          id: string;
          name: string;
          school_year: string | null;
          timezone: string;
        };
        Insert: {
          archived?: boolean;
          archived_at?: string | null;
          code: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          name: string;
          school_year?: string | null;
          timezone?: string;
        };
        Update: {
          archived?: boolean;
          archived_at?: string | null;
          code?: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          name?: string;
          school_year?: string | null;
          timezone?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'classes_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      co_teacher_requests: {
        Row: {
          class_id: string;
          created_at: string;
          id: string;
          user_id: string;
        };
        Insert: {
          class_id: string;
          created_at?: string;
          id?: string;
          user_id: string;
        };
        Update: {
          class_id?: string;
          created_at?: string;
          id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'co_teacher_requests_class_id_fkey';
            columns: ['class_id'];
            isOneToOne: false;
            referencedRelation: 'classes';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'co_teacher_requests_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      completions: {
        Row: {
          assignment_id: string;
          class_id: string;
          completed_at: string;
          user_id: string;
        };
        Insert: {
          assignment_id: string;
          class_id: string;
          completed_at?: string;
          user_id: string;
        };
        Update: {
          assignment_id?: string;
          class_id?: string;
          completed_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'completions_assignment_id_fkey';
            columns: ['assignment_id'];
            isOneToOne: false;
            referencedRelation: 'assignments';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'completions_class_id_fkey';
            columns: ['class_id'];
            isOneToOne: false;
            referencedRelation: 'classes';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'completions_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      cron_heartbeats: {
        Row: {
          name: string;
          ran_at: string;
        };
        Insert: {
          name: string;
          ran_at?: string;
        };
        Update: {
          name?: string;
          ran_at?: string;
        };
        Relationships: [];
      };
      google_calendar_connections: {
        Row: {
          calendar_id: string | null;
          connected_at: string;
          google_email: string;
          google_sub: string;
          include_announcements: boolean;
          include_events: boolean;
          include_personal: boolean;
          include_plans: boolean;
          keep_completed: boolean;
          last_error: string | null;
          last_synced_at: string | null;
          status: string;
          use_google_reminders: boolean;
          user_id: string;
        };
        Insert: {
          calendar_id?: string | null;
          connected_at?: string;
          google_email: string;
          google_sub: string;
          include_announcements?: boolean;
          include_events?: boolean;
          include_personal?: boolean;
          include_plans?: boolean;
          keep_completed?: boolean;
          last_error?: string | null;
          last_synced_at?: string | null;
          status?: string;
          use_google_reminders?: boolean;
          user_id: string;
        };
        Update: {
          calendar_id?: string | null;
          connected_at?: string;
          google_email?: string;
          google_sub?: string;
          include_announcements?: boolean;
          include_events?: boolean;
          include_personal?: boolean;
          include_plans?: boolean;
          keep_completed?: boolean;
          last_error?: string | null;
          last_synced_at?: string | null;
          status?: string;
          use_google_reminders?: boolean;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'google_calendar_connections_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: true;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      google_calendar_tokens: {
        Row: {
          granted_scopes: string[];
          key_id: string;
          refresh_token_ciphertext: string;
          refresh_token_iv: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          granted_scopes: string[];
          key_id: string;
          refresh_token_ciphertext: string;
          refresh_token_iv: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          granted_scopes?: string[];
          key_id?: string;
          refresh_token_ciphertext?: string;
          refresh_token_iv?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'google_calendar_tokens_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: true;
            referencedRelation: 'google_calendar_connections';
            referencedColumns: ['user_id'];
          },
        ];
      };
      google_event_links: {
        Row: {
          content_hash: string;
          google_event_id: string;
          pushed_at: string;
          source_id: string;
          source_type: string;
          user_id: string;
        };
        Insert: {
          content_hash: string;
          google_event_id: string;
          pushed_at?: string;
          source_id: string;
          source_type: string;
          user_id: string;
        };
        Update: {
          content_hash?: string;
          google_event_id?: string;
          pushed_at?: string;
          source_id?: string;
          source_type?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'google_event_links_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      join_attempts: {
        Row: {
          attempted_at: string;
          user_id: string;
        };
        Insert: {
          attempted_at?: string;
          user_id: string;
        };
        Update: {
          attempted_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      join_lookup_failures: {
        Row: {
          failed_at: string;
          ip_hash: string;
          user_id: string | null;
        };
        Insert: {
          failed_at?: string;
          ip_hash: string;
          user_id?: string | null;
        };
        Update: {
          failed_at?: string;
          ip_hash?: string;
          user_id?: string | null;
        };
        Relationships: [];
      };
      memberships: {
        Row: {
          class_id: string;
          id: string;
          joined_at: string;
          role: Database['public']['Enums']['member_role'];
          user_id: string;
        };
        Insert: {
          class_id: string;
          id?: string;
          joined_at?: string;
          role?: Database['public']['Enums']['member_role'];
          user_id: string;
        };
        Update: {
          class_id?: string;
          id?: string;
          joined_at?: string;
          role?: Database['public']['Enums']['member_role'];
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'memberships_class_id_fkey';
            columns: ['class_id'];
            isOneToOne: false;
            referencedRelation: 'classes';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'memberships_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      notification_log: {
        Row: {
          dedupe_key: string;
          sent_at: string;
          user_id: string;
        };
        Insert: {
          dedupe_key: string;
          sent_at?: string;
          user_id: string;
        };
        Update: {
          dedupe_key?: string;
          sent_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      notification_rules: {
        Row: {
          item_type: Database['public']['Enums']['item_type'];
          offset_min: number;
          user_id: string;
        };
        Insert: {
          item_type: Database['public']['Enums']['item_type'];
          offset_min: number;
          user_id: string;
        };
        Update: {
          item_type?: Database['public']['Enums']['item_type'];
          offset_min?: number;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'notification_rules_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      notification_settings: {
        Row: {
          daily_summary_at: string | null;
          enabled: boolean;
          muted_classes: string[];
          plan_starts: boolean;
          quiet_from: string | null;
          quiet_to: string | null;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          daily_summary_at?: string | null;
          enabled?: boolean;
          muted_classes?: string[];
          plan_starts?: boolean;
          quiet_from?: string | null;
          quiet_to?: string | null;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          daily_summary_at?: string | null;
          enabled?: boolean;
          muted_classes?: string[];
          plan_starts?: boolean;
          quiet_from?: string | null;
          quiet_to?: string | null;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'notification_settings_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: true;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      notice_dismissals: {
        Row: { assignment_id: string; dismissed_at: string; user_id: string };
        Insert: { assignment_id: string; dismissed_at?: string; user_id?: string };
        Update: { assignment_id?: string; dismissed_at?: string; user_id?: string };
        Relationships: [];
      };
      personal_overrides: {
        Row: {
          assignment_id: string;
          due_on: string;
          due_time: string | null;
          seen_class_due_on: string | null;
          user_id: string;
        };
        Insert: {
          assignment_id: string;
          due_on: string;
          due_time?: string | null;
          seen_class_due_on?: string | null;
          user_id: string;
        };
        Update: {
          assignment_id?: string;
          due_on?: string;
          due_time?: string | null;
          seen_class_due_on?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'personal_overrides_assignment_id_fkey';
            columns: ['assignment_id'];
            isOneToOne: false;
            referencedRelation: 'assignments';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'personal_overrides_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      personal_tasks: {
        Row: {
          completed_at: string | null;
          created_at: string;
          due_on: string | null;
          due_time: string | null;
          id: string;
          notes: string | null;
          title: string;
          updated_at: string;
          user_id: string;
          workload: number;
        };
        Insert: {
          completed_at?: string | null;
          created_at?: string;
          due_on?: string | null;
          due_time?: string | null;
          id?: string;
          notes?: string | null;
          title: string;
          updated_at?: string;
          user_id: string;
          workload?: number;
        };
        Update: {
          completed_at?: string | null;
          created_at?: string;
          due_on?: string | null;
          due_time?: string | null;
          id?: string;
          notes?: string | null;
          title?: string;
          updated_at?: string;
          user_id?: string;
          workload?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'personal_tasks_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      plan_blocks: {
        Row: {
          assignment_id: string | null;
          day: string;
          id: string;
          minutes: number;
          start_min: number;
          task_id: string | null;
          user_id: string;
        };
        Insert: {
          assignment_id?: string | null;
          day: string;
          id?: string;
          minutes: number;
          start_min: number;
          task_id?: string | null;
          user_id: string;
        };
        Update: {
          assignment_id?: string | null;
          day?: string;
          id?: string;
          minutes?: number;
          start_min?: number;
          task_id?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'plan_blocks_assignment_id_fkey';
            columns: ['assignment_id'];
            isOneToOne: false;
            referencedRelation: 'assignments';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'plan_blocks_task_id_fkey';
            columns: ['task_id'];
            isOneToOne: false;
            referencedRelation: 'personal_tasks';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'plan_blocks_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      profiles: {
        Row: {
          avatar_color: string;
          avatar_url: string | null;
          created_at: string;
          full_name: string;
          id: string;
          locale: string;
          onboarding_intent: string | null;
          time_format: string;
          timezone: string;
          username: string;
          year_format: string;
        };
        Insert: {
          avatar_color?: string;
          avatar_url?: string | null;
          created_at?: string;
          full_name: string;
          id: string;
          locale?: string;
          onboarding_intent?: string | null;
          time_format?: string;
          timezone?: string;
          username: string;
          year_format?: string;
        };
        Update: {
          avatar_color?: string;
          avatar_url?: string | null;
          created_at?: string;
          full_name?: string;
          id?: string;
          locale?: string;
          onboarding_intent?: string | null;
          time_format?: string;
          timezone?: string;
          username?: string;
          year_format?: string;
        };
        Relationships: [];
      };
      push_subscriptions: {
        Row: {
          auth: string;
          created_at: string;
          endpoint: string;
          id: string;
          last_used_at: string | null;
          p256dh: string;
          user_agent: string | null;
          user_id: string;
        };
        Insert: {
          auth: string;
          created_at?: string;
          endpoint: string;
          id?: string;
          last_used_at?: string | null;
          p256dh: string;
          user_agent?: string | null;
          user_id: string;
        };
        Update: {
          auth?: string;
          created_at?: string;
          endpoint?: string;
          id?: string;
          last_used_at?: string | null;
          p256dh?: string;
          user_agent?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'push_subscriptions_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      rate_hits: {
        Row: {
          at: string;
          key: string;
        };
        Insert: {
          at?: string;
          key: string;
        };
        Update: {
          at?: string;
          key?: string;
        };
        Relationships: [];
      };
      staff_allowlist: {
        Row: {
          added_at: string;
          added_by: string | null;
          email: string;
        };
        Insert: {
          added_at?: string;
          added_by?: string | null;
          email: string;
        };
        Update: {
          added_at?: string;
          added_by?: string | null;
          email?: string;
        };
        Relationships: [];
      };
      subjects: {
        Row: {
          class_id: string;
          color: string;
          id: string;
          name: string;
          room: string | null;
          sort_order: number;
          teacher_name: string | null;
        };
        Insert: {
          class_id: string;
          color: string;
          id?: string;
          name: string;
          room?: string | null;
          sort_order?: number;
          teacher_name?: string | null;
        };
        Update: {
          class_id?: string;
          color?: string;
          id?: string;
          name?: string;
          room?: string | null;
          sort_order?: number;
          teacher_name?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'subjects_class_id_fkey';
            columns: ['class_id'];
            isOneToOne: false;
            referencedRelation: 'classes';
            referencedColumns: ['id'];
          },
        ];
      };
      sync_versions: {
        Row: {
          changed_at: string;
          id: string;
        };
        Insert: {
          changed_at?: string;
          id: string;
        };
        Update: {
          changed_at?: string;
          id?: string;
        };
        Relationships: [];
      };
      timetable_settings: {
        Row: {
          class_id: string;
          include_saturday: boolean;
          include_sunday: boolean;
          lunch: Json;
          short_days: string[];
        };
        Insert: {
          class_id: string;
          include_saturday?: boolean;
          include_sunday?: boolean;
          lunch?: Json;
          short_days?: string[];
        };
        Update: {
          class_id?: string;
          include_saturday?: boolean;
          include_sunday?: boolean;
          lunch?: Json;
          short_days?: string[];
        };
        Relationships: [
          {
            foreignKeyName: 'timetable_settings_class_id_fkey';
            columns: ['class_id'];
            isOneToOne: true;
            referencedRelation: 'classes';
            referencedColumns: ['id'];
          },
        ];
      };
      timetable_slots: {
        Row: {
          class_id: string;
          day_of_week: number;
          id: string;
          period_number: number;
          room: string | null;
          subject_id: string;
        };
        Insert: {
          class_id: string;
          day_of_week: number;
          id?: string;
          period_number: number;
          room?: string | null;
          subject_id: string;
        };
        Update: {
          class_id?: string;
          day_of_week?: number;
          id?: string;
          period_number?: number;
          room?: string | null;
          subject_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'timetable_slots_class_id_fkey';
            columns: ['class_id'];
            isOneToOne: false;
            referencedRelation: 'classes';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'timetable_slots_subject_id_fkey';
            columns: ['subject_id'];
            isOneToOne: false;
            referencedRelation: 'subjects';
            referencedColumns: ['id'];
          },
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      add_coteacher: { Args: { p_class: string; p_email: string }; Returns: string };
      admin_cancel_placement: { Args: { p_class: string; p_email: string }; Returns: undefined };
      admin_class: { Args: { p_class: string }; Returns: Json };
      admin_classes: { Args: Record<PropertyKey, never>; Returns: Json };
      admin_create_class: { Args: { p_name: string; p_school_year: string }; Returns: string };
      admin_find_people: { Args: { p_query: string }; Returns: Json };
      admin_log_page: { Args: { p_before?: string }; Returns: Json };
      admin_place: {
        Args: {
          p_class: string;
          p_email: string;
          p_owner: boolean;
          p_role: Database['public']['Enums']['member_role'];
        };
        Returns: string;
      };
      admin_place_many: { Args: { p_rows: Json }; Returns: Json };
      admin_regenerate_code: { Args: { p_class: string }; Returns: string };
      admin_remove_member: { Args: { p_class: string; p_user: string }; Returns: undefined };
      admin_save_subjects: {
        Args: { p_class: string; p_move_to?: string; p_subjects: Json };
        Returns: undefined;
      };
      admin_set_admin: { Args: { p_email: string; p_on: boolean }; Returns: undefined };
      admin_set_archived: { Args: { p_archived: boolean; p_class: string }; Returns: undefined };
      admin_set_domains: { Args: { p_domains: string[] }; Returns: undefined };
      admin_set_owner: { Args: { p_class: string; p_user: string }; Returns: undefined };
      admin_set_staff: { Args: { p_email: string; p_on: boolean }; Returns: undefined };
      admin_set_staff_pattern: { Args: { p_pattern: string }; Returns: undefined };
      admin_settings: { Args: Record<PropertyKey, never>; Returns: Json };
      admin_update_class: {
        Args: { p_class: string; p_name: string; p_school_year: string };
        Returns: undefined;
      };
      am_i_admin: { Args: Record<PropertyKey, never>; Returns: boolean };
      am_i_staff: { Args: Record<PropertyKey, never>; Returns: boolean };
      can_manage: { Args: { p_class: string }; Returns: boolean };
      check_join_rate: { Args: Record<PropertyKey, never>; Returns: undefined };
      claim_calendar_jobs: {
        Args: { p_limit?: number };
        Returns: {
          attempts: number;
          enqueued_at: string;
          next_attempt_at: string;
          source_id: string;
          source_type: string;
          user_id: string;
        }[];
        SetofOptions: {
          from: '*';
          to: 'calendar_sync_queue';
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      claim_push_subscription: {
        Args: { p_auth: string; p_endpoint: string; p_p256dh: string; p_user_agent: string };
        Returns: undefined;
      };
      create_class: {
        Args: { p_name: string; p_school_year: string; p_subjects: Json };
        Returns: {
          archived: boolean;
          archived_at: string | null;
          code: string;
          created_at: string;
          created_by: string | null;
          id: string;
          name: string;
          school_year: string | null;
          timezone: string;
        };
        SetofOptions: {
          from: '*';
          to: 'classes';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      find_class_by_code: { Args: { p_code: string }; Returns: string };
      gcal_enqueue: {
        Args: { p_source: string; p_type: string; p_user: string };
        Returns: undefined;
      };
      gen_class_code: { Args: Record<PropertyKey, never>; Returns: string };
      housekeeping: { Args: Record<PropertyKey, never>; Returns: undefined };
      is_member: { Args: { p_class: string }; Returns: boolean };
      is_owner: { Args: { p_class: string }; Returns: boolean };
      is_staff_email: { Args: { p_email: string }; Returns: boolean };
      is_teacher: { Args: { p_class: string }; Returns: boolean };
      join_class: { Args: { p_code: string }; Returns: Json };
      local_time_in: { Args: { p_from: string; p_time: string; p_to: string }; Returns: boolean };
      my_class_ids: { Args: Record<PropertyKey, never>; Returns: string[] };
      my_role: { Args: { p_class: string }; Returns: Database['public']['Enums']['member_role'] };
      my_teacher_class_ids: { Args: Record<PropertyKey, never>; Returns: string[] };
      preview_class: {
        Args: { p_code: string };
        Returns: {
          already_member: boolean;
          class_id: string;
          due_this_week: number;
          member_count: number;
          name: string;
          school_year: string;
          subject_count: number;
          teacher_name: string;
        }[];
      };
      plan_start_candidates: {
        Args: { p_from: string; p_to: string };
        Returns: {
          assignment_id: string;
          block_id: string;
          day: string;
          start_min: number;
          title: string;
          user_id: string;
        }[];
      };
      rate_ok: { Args: { p_key: string; p_max: number; p_window_min: number }; Returns: boolean };
      regenerate_code: { Args: { p_class: string }; Returns: string };
      restore_code: { Args: { p_class: string }; Returns: string };
      restore_member: { Args: { p_class: string; p_user: string }; Returns: undefined };
      reminder_candidates: {
        Args: { p_from: string; p_to: string };
        Returns: {
          assignment_id: string;
          due_on: string;
          due_time: string;
          personal: boolean;
          title: string;
          type: Database['public']['Enums']['item_type'];
          user_id: string;
        }[];
      };
      remove_subject: { Args: { p_reassign_to: string; p_subject: string }; Returns: undefined };
      request_ip_hash: { Args: Record<PropertyKey, never>; Returns: string };
      reset_calendar_token: { Args: Record<PropertyKey, never>; Returns: string };
      resolve_coteacher_request: {
        Args: { p_approve: boolean; p_request: string };
        Returns: undefined;
      };
      save_notification_prefs: {
        Args: {
          p_daily_at: string;
          p_enabled: boolean;
          p_locale: string;
          p_muted: string[];
          p_plan_starts?: boolean;
          p_quiet_from: string;
          p_quiet_to: string;
          p_rules: Json;
        };
        Returns: undefined;
      };
      save_timetable: {
        Args: { p_bells: Json; p_class: string; p_settings: Json; p_slots: Json };
        Returns: undefined;
      };
      set_manager: {
        Args: { p_class: string; p_is_manager: boolean; p_user: string };
        Returns: undefined;
      };
      shares_class_with: { Args: { p_user: string }; Returns: boolean };
      visible_profile_ids: { Args: Record<PropertyKey, never>; Returns: string[] };
    };
    Enums: {
      item_type: 'HOMEWORK' | 'TEST' | 'PROJECT' | 'QUIZ' | 'EVENT' | 'ANNOUNCEMENT';
      member_role: 'STUDENT' | 'STUDENT_MANAGER' | 'TEACHER';
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, 'public'>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    ? (DefaultSchema['Tables'] & DefaultSchema['Views'])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema['Enums'] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums']
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums'][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema['Enums']
    ? DefaultSchema['Enums'][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema['CompositeTypes'] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes']
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes'][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema['CompositeTypes']
    ? DefaultSchema['CompositeTypes'][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      item_type: ['HOMEWORK', 'TEST', 'PROJECT', 'QUIZ', 'EVENT', 'ANNOUNCEMENT'],
      member_role: ['STUDENT', 'STUDENT_MANAGER', 'TEACHER'],
    },
  },
} as const;
