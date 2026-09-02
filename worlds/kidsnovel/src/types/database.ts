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
    PostgrestVersion: "13.0.4"
  }
  public: {
    Tables: {
      character_styles: {
        Row: {
          created_at: string
          id: string
          image_url: string
          name: string
        }
        Insert: {
          created_at?: string
          id?: string
          image_url: string
          name: string
        }
        Update: {
          created_at?: string
          id?: string
          image_url?: string
          name?: string
        }
        Relationships: []
      }
      characters: {
        Row: {
          completed_at: string | null
          created_at: string
          error_message: string | null
          gender: string | null
          id: string
          job_id: string | null
          name: string
          render_url: string | null
          request_id: string | null
          source: string | null
          source_image_url: string | null
          status: string | null
          style_id: string
          target_age: number
          updated_at: string
          user_id: string
        }
        Insert: {
          completed_at?: string | null
          created_at?: string
          error_message?: string | null
          gender?: string | null
          id?: string
          job_id?: string | null
          name: string
          render_url?: string | null
          request_id?: string | null
          source?: string | null
          source_image_url?: string | null
          status?: string | null
          style_id: string
          target_age: number
          updated_at?: string
          user_id: string
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          error_message?: string | null
          gender?: string | null
          id?: string
          job_id?: string | null
          name?: string
          render_url?: string | null
          request_id?: string | null
          source?: string | null
          source_image_url?: string | null
          status?: string | null
          style_id?: string
          target_age?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "characters_style_id_fkey"
            columns: ["style_id"]
            isOneToOne: false
            referencedRelation: "character_styles"
            referencedColumns: ["id"]
          },
        ]
      }
      jobs: {
        Row: {
          callback_secret: string | null
          created_at: string
          error: string | null
          id: string
          payload: Json | null
          status: string | null
          type: string
          updated_at: string
          user_id: string
        }
        Insert: {
          callback_secret?: string | null
          created_at?: string
          error?: string | null
          id?: string
          payload?: Json | null
          status?: string | null
          type: string
          updated_at?: string
          user_id: string
        }
        Update: {
          callback_secret?: string | null
          created_at?: string
          error?: string | null
          id?: string
          payload?: Json | null
          status?: string | null
          type?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          first_name: string | null
          free_token_granted: boolean | null
          gender: string | null
          last_name: string | null
          locale: string | null
          marketing_consent: boolean | null
          name: string | null
          terms_accepted: boolean | null
          theme_mode: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          avatar_url?: string | null
          created_at?: string
          first_name?: string | null
          free_token_granted?: boolean | null
          gender?: string | null
          last_name?: string | null
          locale?: string | null
          marketing_consent?: boolean | null
          name?: string | null
          terms_accepted?: boolean | null
          theme_mode?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          first_name?: string | null
          free_token_granted?: boolean | null
          gender?: string | null
          last_name?: string | null
          locale?: string | null
          marketing_consent?: boolean | null
          name?: string | null
          terms_accepted?: boolean | null
          theme_mode?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      purchases: {
        Row: {
          amount_cents: number
          created_at: string
          id: string
          provider: string | null
          provider_ref: string | null
          status: string | null
          tokens: number
          user_id: string
        }
        Insert: {
          amount_cents: number
          created_at?: string
          id?: string
          provider?: string | null
          provider_ref?: string | null
          status?: string | null
          tokens: number
          user_id: string
        }
        Update: {
          amount_cents?: number
          created_at?: string
          id?: string
          provider?: string | null
          provider_ref?: string | null
          status?: string | null
          tokens?: number
          user_id?: string
        }
        Relationships: []
      }
      stories: {
        Row: {
          character_visual_guide: Json | null
          child_age: number
          cover_image_prompt: string | null
          cover_url: string | null
          created_at: string
          custom_prompt: string | null
          id: string
          interest: string | null
          is_public: boolean | null
          language: string
          last_error_message: string | null
          pages_planned: number
          pdf_generated_at: string | null
          pdf_generation_status:
            | Database["public"]["Enums"]["image_generation_status_enum"]
            | null
          pdf_url: string | null
          shared_at: string | null
          story_long_summary: string | null
          story_outline: Json | null
          story_outline_raw: string | null
          story_preview_status: string | null
          story_status: Database["public"]["Enums"]["story_status_enum"] | null
          summary: string | null
          theme: string | null
          title: string | null
          updated_at: string
          user_id: string
          with_video: boolean | null
        }
        Insert: {
          character_visual_guide?: Json | null
          child_age: number
          cover_image_prompt?: string | null
          cover_url?: string | null
          created_at?: string
          custom_prompt?: string | null
          id?: string
          interest?: string | null
          is_public?: boolean | null
          language?: string
          last_error_message?: string | null
          pages_planned?: number
          pdf_generated_at?: string | null
          pdf_generation_status?:
            | Database["public"]["Enums"]["image_generation_status_enum"]
            | null
          pdf_url?: string | null
          shared_at?: string | null
          story_long_summary?: string | null
          story_outline?: Json | null
          story_outline_raw?: string | null
          story_preview_status?: string | null
          story_status?: Database["public"]["Enums"]["story_status_enum"] | null
          summary?: string | null
          theme?: string | null
          title?: string | null
          updated_at?: string
          user_id: string
          with_video?: boolean | null
        }
        Update: {
          character_visual_guide?: Json | null
          child_age?: number
          cover_image_prompt?: string | null
          cover_url?: string | null
          created_at?: string
          custom_prompt?: string | null
          id?: string
          interest?: string | null
          is_public?: boolean | null
          language?: string
          last_error_message?: string | null
          pages_planned?: number
          pdf_generated_at?: string | null
          pdf_generation_status?:
            | Database["public"]["Enums"]["image_generation_status_enum"]
            | null
          pdf_url?: string | null
          shared_at?: string | null
          story_long_summary?: string | null
          story_outline?: Json | null
          story_outline_raw?: string | null
          story_preview_status?: string | null
          story_status?: Database["public"]["Enums"]["story_status_enum"] | null
          summary?: string | null
          theme?: string | null
          title?: string | null
          updated_at?: string
          user_id?: string
          with_video?: boolean | null
        }
        Relationships: []
      }
      story_characters: {
        Row: {
          age: number | null
          character_id: string | null
          created_at: string
          description: string | null
          gender: string | null
          id: string
          image_url: string | null
          name: string | null
          role: string | null
          source: string | null
          story_id: string
          style: string
        }
        Insert: {
          age?: number | null
          character_id?: string | null
          created_at?: string
          description?: string | null
          gender?: string | null
          id?: string
          image_url?: string | null
          name?: string | null
          role?: string | null
          source?: string | null
          story_id: string
          style: string
        }
        Update: {
          age?: number | null
          character_id?: string | null
          created_at?: string
          description?: string | null
          gender?: string | null
          id?: string
          image_url?: string | null
          name?: string | null
          role?: string | null
          source?: string | null
          story_id?: string
          style?: string
        }
        Relationships: [
          {
            foreignKeyName: "story_characters_character_id_fkey"
            columns: ["character_id"]
            isOneToOne: false
            referencedRelation: "characters"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "story_characters_story_id_fkey"
            columns: ["story_id"]
            isOneToOne: false
            referencedRelation: "stories"
            referencedColumns: ["id"]
          },
        ]
      }
      story_pages: {
        Row: {
          audio_url: string | null
          character_ids: string[] | null
          character_visual_details: string | null
          characters: Json | null
          created_at: string
          error_count: number | null
          id: string
          image_prompt: Json | null
          image_prompt_text: string | null
          image_url: string | null
          last_error_at: string | null
          last_error_message: string | null
          page_no: number
          status: string | null
          story_id: string
          text: string | null
          updated_at: string
          video_url: string | null
        }
        Insert: {
          audio_url?: string | null
          character_ids?: string[] | null
          character_visual_details?: string | null
          characters?: Json | null
          created_at?: string
          error_count?: number | null
          id?: string
          image_prompt?: Json | null
          image_prompt_text?: string | null
          image_url?: string | null
          last_error_at?: string | null
          last_error_message?: string | null
          page_no: number
          status?: string | null
          story_id: string
          text?: string | null
          updated_at?: string
          video_url?: string | null
        }
        Update: {
          audio_url?: string | null
          character_ids?: string[] | null
          character_visual_details?: string | null
          characters?: Json | null
          created_at?: string
          error_count?: number | null
          id?: string
          image_prompt?: Json | null
          image_prompt_text?: string | null
          image_url?: string | null
          last_error_at?: string | null
          last_error_message?: string | null
          page_no?: number
          status?: string | null
          story_id?: string
          text?: string | null
          updated_at?: string
          video_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "story_pages_story_id_fkey"
            columns: ["story_id"]
            isOneToOne: false
            referencedRelation: "stories"
            referencedColumns: ["id"]
          },
        ]
      }
      tickets: {
        Row: {
          created_at: string
          description: string
          id: string
          image_url: string | null
          priority: string
          status: string
          title: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          description: string
          id?: string
          image_url?: string | null
          priority?: string
          status?: string
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          description?: string
          id?: string
          image_url?: string | null
          priority?: string
          status?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      tokens_ledger: {
        Row: {
          balance_after: number
          change: number
          created_at: string
          id: string
          reason: string
          ref_id: string | null
          ref_type: string | null
          user_id: string
        }
        Insert: {
          balance_after: number
          change: number
          created_at?: string
          id?: string
          reason: string
          ref_id?: string | null
          ref_type?: string | null
          user_id: string
        }
        Update: {
          balance_after?: number
          change?: number
          created_at?: string
          id?: string
          reason?: string
          ref_id?: string | null
          ref_type?: string | null
          user_id?: string
        }
        Relationships: []
      }
      webhook_events: {
        Row: {
          event_type: string
          id: string
          job_id: string | null
          payload: Json
          received_at: string
          signature: string | null
        }
        Insert: {
          event_type: string
          id?: string
          job_id?: string | null
          payload: Json
          received_at?: string
          signature?: string | null
        }
        Update: {
          event_type?: string
          id?: string
          job_id?: string | null
          payload?: Json
          received_at?: string
          signature?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "webhook_events_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "jobs"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      api_approve_story: { Args: { story_id: string }; Returns: boolean }
      api_cancel_story: { Args: { story_id: string }; Returns: boolean }
      bytea_to_text: { Args: { data: string }; Returns: string }
      get_token_balance: { Args: { user_uuid: string }; Returns: number }
      grant_free_token: { Args: { user_uuid: string }; Returns: undefined }
      http: {
        Args: { request: Database["public"]["CompositeTypes"]["http_request"] }
        Returns: Database["public"]["CompositeTypes"]["http_response"]
        SetofOptions: {
          from: "http_request"
          to: "http_response"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      http_delete:
        | {
            Args: { uri: string }
            Returns: Database["public"]["CompositeTypes"]["http_response"]
            SetofOptions: {
              from: "*"
              to: "http_response"
              isOneToOne: true
              isSetofReturn: false
            }
          }
        | {
            Args: { content: string; content_type: string; uri: string }
            Returns: Database["public"]["CompositeTypes"]["http_response"]
            SetofOptions: {
              from: "*"
              to: "http_response"
              isOneToOne: true
              isSetofReturn: false
            }
          }
      http_get:
        | {
            Args: { uri: string }
            Returns: Database["public"]["CompositeTypes"]["http_response"]
            SetofOptions: {
              from: "*"
              to: "http_response"
              isOneToOne: true
              isSetofReturn: false
            }
          }
        | {
            Args: { data: Json; uri: string }
            Returns: Database["public"]["CompositeTypes"]["http_response"]
            SetofOptions: {
              from: "*"
              to: "http_response"
              isOneToOne: true
              isSetofReturn: false
            }
          }
      http_head: {
        Args: { uri: string }
        Returns: Database["public"]["CompositeTypes"]["http_response"]
        SetofOptions: {
          from: "*"
          to: "http_response"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      http_header: {
        Args: { field: string; value: string }
        Returns: Database["public"]["CompositeTypes"]["http_header"]
        SetofOptions: {
          from: "*"
          to: "http_header"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      http_list_curlopt: {
        Args: never
        Returns: {
          curlopt: string
          value: string
        }[]
      }
      http_patch: {
        Args: { content: string; content_type: string; uri: string }
        Returns: Database["public"]["CompositeTypes"]["http_response"]
        SetofOptions: {
          from: "*"
          to: "http_response"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      http_post:
        | {
            Args: { content: string; content_type: string; uri: string }
            Returns: Database["public"]["CompositeTypes"]["http_response"]
            SetofOptions: {
              from: "*"
              to: "http_response"
              isOneToOne: true
              isSetofReturn: false
            }
          }
        | {
            Args: { data: Json; uri: string }
            Returns: Database["public"]["CompositeTypes"]["http_response"]
            SetofOptions: {
              from: "*"
              to: "http_response"
              isOneToOne: true
              isSetofReturn: false
            }
          }
      http_put: {
        Args: { content: string; content_type: string; uri: string }
        Returns: Database["public"]["CompositeTypes"]["http_response"]
        SetofOptions: {
          from: "*"
          to: "http_response"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      http_reset_curlopt: { Args: never; Returns: boolean }
      http_set_curlopt: {
        Args: { curlopt: string; value: string }
        Returns: boolean
      }
      reset_story_workflow: { Args: { story_uuid: string }; Returns: boolean }
      share_story: {
        Args: { make_public: boolean; story_uuid: string }
        Returns: boolean
      }
      test_pg_net: { Args: never; Returns: string }
      text_to_bytea: { Args: { data: string }; Returns: string }
      trigger_image_generation: {
        Args: {
          p_batch_size?: number
          p_max_concurrency?: number
          p_start_page?: number
          p_story_id: string
        }
        Returns: undefined
      }
      trigger_next_image_batch: {
        Args: {
          p_batch_size?: number
          p_max_concurrency?: number
          p_start_page: number
          p_story_id: string
        }
        Returns: undefined
      }
      urlencode:
        | { Args: { data: Json }; Returns: string }
        | {
            Args: { string: string }
            Returns: {
              error: true
            } & "Could not choose the best candidate function between: public.urlencode(string => bytea), public.urlencode(string => varchar). Try renaming the parameters or the function itself in the database so function overloading can be resolved"
          }
        | {
            Args: { string: string }
            Returns: {
              error: true
            } & "Could not choose the best candidate function between: public.urlencode(string => bytea), public.urlencode(string => varchar). Try renaming the parameters or the function itself in the database so function overloading can be resolved"
          }
    }
    Enums: {
      content_generation_status_enum:
        | "pending"
        | "generating"
        | "completed"
        | "failed"
      image_generation_status_enum:
        | "pending"
        | "generating"
        | "completed"
        | "failed"
      image_type_enum: "cover" | "page"
      story_status_enum:
        | "pending"
        | "content_generating"
        | "content_ready"
        | "characters_generating"
        | "characters_ready"
        | "cover_generating"
        | "cover_ready"
        | "pages_generating"
        | "pages_ready"
        | "completed"
        | "error"
        | "awaiting_approval"
        | "approved"
    }
    CompositeTypes: {
      http_header: {
        field: string | null
        value: string | null
      }
      http_request: {
        method: unknown
        uri: string | null
        headers: Database["public"]["CompositeTypes"]["http_header"][] | null
        content_type: string | null
        content: string | null
      }
      http_response: {
        status: number | null
        content_type: string | null
        headers: Database["public"]["CompositeTypes"]["http_header"][] | null
        content: string | null
      }
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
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
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      content_generation_status_enum: [
        "pending",
        "generating",
        "completed",
        "failed",
      ],
      image_generation_status_enum: [
        "pending",
        "generating",
        "completed",
        "failed",
      ],
      image_type_enum: ["cover", "page"],
      story_status_enum: [
        "pending",
        "content_generating",
        "content_ready",
        "characters_generating",
        "characters_ready",
        "cover_generating",
        "cover_ready",
        "pages_generating",
        "pages_ready",
        "completed",
        "error",
        "awaiting_approval",
        "approved",
      ],
    },
  },
} as const
