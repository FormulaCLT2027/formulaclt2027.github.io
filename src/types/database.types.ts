export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.2"
  }
  public: {
    Tables: {
      circuit_annotations: {
        Row: {
          annotation_type: string
          created_at: string
          description: string
          driver_id: string
          id: string
          round_id: string
          speed_kmh: number | null
          x_pct: number
          y_pct: number
        }
        ComputedFields: never
        Insert: {
          annotation_type: string
          created_at?: string
          description: string
          driver_id: string
          id?: string
          round_id: string
          speed_kmh?: number | null
          x_pct: number
          y_pct: number
        }
        Update: {
          annotation_type?: string
          created_at?: string
          description?: string
          driver_id?: string
          id?: string
          round_id?: string
          speed_kmh?: number | null
          x_pct?: number
          y_pct?: number
        }
        Relationships: [
          {
            foreignKeyName: "circuit_annotations_driver_id_fkey"
            columns: ["driver_id"]
            isOneToOne: false
            referencedRelation: "drivers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "circuit_annotations_round_id_fkey"
            columns: ["round_id"]
            isOneToOne: false
            referencedRelation: "rounds"
            referencedColumns: ["id"]
          },
        ]
      }
      drivers: {
        Row: {
          active: boolean
          bio: string | null
          created_at: string
          full_name: string
          id: string
          instagram_handle: string | null
          kart_number: string
          nationality_code: string | null
          nickname: string | null
          photo_url: string | null
          points: number
          profile_updated_at: string | null
          team_id: string | null
          wins: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          bio?: string | null
          created_at?: string
          full_name: string
          id?: string
          instagram_handle?: string | null
          kart_number: string
          nationality_code?: string | null
          nickname?: string | null
          photo_url?: string | null
          points?: number
          profile_updated_at?: string | null
          team_id?: string | null
          wins?: number
        }
        Update: {
          active?: boolean
          bio?: string | null
          created_at?: string
          full_name?: string
          id?: string
          instagram_handle?: string | null
          kart_number?: string
          nationality_code?: string | null
          nickname?: string | null
          photo_url?: string | null
          points?: number
          profile_updated_at?: string | null
          team_id?: string | null
          wins?: number
        }
        Relationships: [
          {
            foreignKeyName: "drivers_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      fan_comments: {
        Row: {
          body: string
          created_at: string
          display_name: string
          driver_id: string
          id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          display_name: string
          driver_id: string
          id?: string
        }
        Update: {
          body?: string
          created_at?: string
          display_name?: string
          driver_id?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fan_comments_driver_id_fkey"
            columns: ["driver_id"]
            isOneToOne: false
            referencedRelation: "drivers"
            referencedColumns: ["id"]
          },
        ]
      }
      season_setup: {
        Row: {
          calendar_confirmed: boolean
          created_at: string
          kart_numbers_confirmed: boolean
          meeting_notes: string
          regulations: string
          scoring_system: string
          season_year: number
          teams_duos_confirmed: boolean
          tiebreakers: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          calendar_confirmed?: boolean
          created_at?: string
          kart_numbers_confirmed?: boolean
          meeting_notes?: string
          regulations?: string
          scoring_system?: string
          season_year: number
          teams_duos_confirmed?: boolean
          tiebreakers?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          calendar_confirmed?: boolean
          created_at?: string
          kart_numbers_confirmed?: boolean
          meeting_notes?: string
          regulations?: string
          scoring_system?: string
          season_year?: number
          teams_duos_confirmed?: boolean
          tiebreakers?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      news_posts: {
        Row: {
          body: string
          category: string
          cover_image_url: string | null
          created_at: string
          created_by: string | null
          excerpt: string
          id: string
          is_featured: boolean
          is_published: boolean
          published_at: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          body: string
          category?: string
          cover_image_url?: string | null
          created_at?: string
          created_by?: string | null
          excerpt: string
          id?: string
          is_featured?: boolean
          is_published?: boolean
          published_at?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          body?: string
          category?: string
          cover_image_url?: string | null
          created_at?: string
          created_by?: string | null
          excerpt?: string
          id?: string
          is_featured?: boolean
          is_published?: boolean
          published_at?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      race_gallery_media: {
        Row: {
          caption: string
          content_type: string
          created_at: string
          driver_id: string
          file_size_bytes: number
          id: string
          media_type: string
          original_file_name: string
          storage_path: string
        }
        ComputedFields: never
        Insert: {
          caption?: string
          content_type: string
          created_at?: string
          driver_id: string
          file_size_bytes: number
          id?: string
          media_type: string
          original_file_name: string
          storage_path: string
        }
        Update: {
          caption?: string
          content_type?: string
          created_at?: string
          driver_id?: string
          file_size_bytes?: number
          id?: string
          media_type?: string
          original_file_name?: string
          storage_path?: string
        }
        Relationships: [
          {
            foreignKeyName: "race_gallery_media_driver_id_fkey"
            columns: ["driver_id"]
            isOneToOne: false
            referencedRelation: "drivers"
            referencedColumns: ["id"]
          },
        ]
      }
      race_results: {
        Row: {
          average_speed_kmh: number | null
          best_lap_ms: number
          best_lap_number: number | null
          created_at: string
          driver_id: string
          gap_to_leader_ms: number | null
          gap_to_next_ms: number | null
          id: string
          is_classified: boolean
          laps_completed: number
          position: number
          reported_driver_name: string
          reported_kart_number: string
          session_id: string
          total_time_ms: number | null
        }
        ComputedFields: never
        Insert: {
          average_speed_kmh?: number | null
          best_lap_ms: number
          best_lap_number?: number | null
          created_at?: string
          driver_id: string
          gap_to_leader_ms?: number | null
          gap_to_next_ms?: number | null
          id?: string
          is_classified?: boolean
          laps_completed: number
          position: number
          reported_driver_name: string
          reported_kart_number: string
          session_id: string
          total_time_ms?: number | null
        }
        Update: {
          average_speed_kmh?: number | null
          best_lap_ms?: number
          best_lap_number?: number | null
          created_at?: string
          driver_id?: string
          gap_to_leader_ms?: number | null
          gap_to_next_ms?: number | null
          id?: string
          is_classified?: boolean
          laps_completed?: number
          position?: number
          reported_driver_name?: string
          reported_kart_number?: string
          session_id?: string
          total_time_ms?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "race_results_driver_id_fkey"
            columns: ["driver_id"]
            isOneToOne: false
            referencedRelation: "drivers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "race_results_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "race_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      race_sessions: {
        Row: {
          id: string
          imported_at: string
          imported_by: string
          report_file_name: string
          report_sha256: string
          report_storage_path: string
          report_title: string | null
          round_id: string
          session_kind: string
          session_name: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          imported_at?: string
          imported_by: string
          report_file_name: string
          report_sha256: string
          report_storage_path: string
          report_title?: string | null
          round_id: string
          session_kind: string
          session_name: string
        }
        Update: {
          id?: string
          imported_at?: string
          imported_by?: string
          report_file_name?: string
          report_sha256?: string
          report_storage_path?: string
          report_title?: string | null
          round_id?: string
          session_kind?: string
          session_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "race_sessions_round_id_fkey"
            columns: ["round_id"]
            isOneToOne: false
            referencedRelation: "rounds"
            referencedColumns: ["id"]
          },
        ]
      }
      rounds: {
        Row: {
          circuit_image_url: string | null
          circuit_path: NonNullable<Json>
          created_at: string
          id: string
          race_date: string | null
          round_number: number
          status: string
          title: string
          venue: string | null
        }
        ComputedFields: never
        Insert: {
          circuit_image_url?: string | null
          circuit_path?: NonNullable<Json>
          created_at?: string
          id?: string
          race_date?: string | null
          round_number: number
          status?: string
          title: string
          venue?: string | null
        }
        Update: {
          circuit_image_url?: string | null
          circuit_path?: NonNullable<Json>
          created_at?: string
          id?: string
          race_date?: string | null
          round_number?: number
          status?: string
          title?: string
          venue?: string | null
        }
        Relationships: []
      }
      teams: {
        Row: {
          color: string
          created_at: string
          icon_url: string | null
          id: string
          image_url: string | null
          name: string
        }
        ComputedFields: never
        Insert: {
          color?: string
          created_at?: string
          icon_url?: string | null
          id?: string
          image_url?: string | null
          name: string
        }
        Update: {
          color?: string
          created_at?: string
          icon_url?: string | null
          id?: string
          image_url?: string | null
          name?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      get_driver_fan_stats: {
        Args: { p_voter_key: string }
        Returns: {
          driver_id: string
          favorites: number
          likes: number
          viewer_favorited: boolean
          viewer_liked: boolean
        }[]
      }
      is_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      publish_laptime_import: {
        Args: {
          p_report_file_name: string
          p_report_sha256: string
          p_report_storage_path: string
          p_report_title: string
          p_results: Json
          p_round_id: string
          p_session_kind: string
          p_session_name: string
        }
        Returns: string
      }
      set_driver_circuit_access: {
        Args: { p_access_code: string; p_driver_id: string }
        Returns: boolean
      }
      submit_circuit_annotation: {
        Args: {
          p_access_code: string
          p_annotation_type: string
          p_description: string
          p_driver_id: string
          p_round_id: string
          p_speed_kmh?: number
          p_voter_key: string
          p_x_pct: number
          p_y_pct: number
        }
        Returns: {
          annotation_type: string
          created_at: string
          description: string
          driver_id: string
          id: string
          round_id: string
          speed_kmh: number
          x_pct: number
          y_pct: number
        }[]
      }
      submit_fan_comment: {
        Args: {
          p_body: string
          p_display_name: string
          p_driver_id: string
          p_voter_key: string
        }
        Returns: {
          body: string
          created_at: string
          display_name: string
          driver_id: string
          id: string
        }[]
      }
      toggle_driver_fan_vote: {
        Args: { p_driver_id: string; p_reaction: string; p_voter_key: string }
        Returns: boolean
      }
      update_driver_photo_profile: {
        Args: {
          p_access_code: string
          p_driver_id: string
          p_photo_url: string
        }
        Returns: boolean
      }
      update_driver_public_profile: {
        Args: {
          p_access_code: string
          p_bio: string
          p_driver_id: string
          p_instagram_handle: string
          p_nickname: string
        }
        Returns: boolean
      }
      update_driver_profile_with_kart: {
        Args: {
          p_access_code: string | null
          p_bio: string
          p_driver_id: string
          p_instagram_handle: string
          p_kart_number: string
          p_nickname: string
        }
        Returns: boolean
      }
      update_driver_nationality: {
        Args: {
          p_access_code: string | null
          p_driver_id: string
          p_nationality_code: string | null
        }
        Returns: boolean
      }
      verify_circuit_pilot_access: {
        Args: { p_access_code: string; p_driver_id: string }
        Returns: boolean
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
