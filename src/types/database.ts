export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export interface Database {
  public: {
    Tables: {
      stores: {
        Row: {
          id: string;
          owner_id: string;
          name: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          owner_id: string;
          name: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          owner_id?: string;
          name?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      customers: {
        Row: {
          id: string;
          store_id: string;
          name: string;
          normalized_name: string;
          phone_optional: string | null;
          credit_limit: number | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          store_id: string;
          name: string;
          normalized_name: string;
          phone_optional?: string | null;
          credit_limit?: number | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          store_id?: string;
          name?: string;
          normalized_name?: string;
          phone_optional?: string | null;
          credit_limit?: number | null;
          created_at?: string;
        };
        Relationships: [];
      };
      pages: {
        Row: {
          id: string;
          store_id: string;
          image_path: string;
          page_date: string | null;
          written_total: number | null;
          computed_total: number;
          has_page_discrepancy: boolean;
          status: "processing" | "needs_review" | "retake_requested" | "confirmed";
          retake_reason: string | null;
          model: string;
          latency_ms: number | null;
          created_at: string;
          confirmed_at: string | null;
        };
        Insert: {
          id?: string;
          store_id: string;
          image_path: string;
          page_date?: string | null;
          written_total?: number | null;
          computed_total?: number;
          has_page_discrepancy?: boolean;
          status?: "processing" | "needs_review" | "retake_requested" | "confirmed";
          retake_reason?: string | null;
          model?: string;
          latency_ms?: number | null;
          created_at?: string;
          confirmed_at?: string | null;
        };
        Update: {
          id?: string;
          store_id?: string;
          image_path?: string;
          page_date?: string | null;
          written_total?: number | null;
          computed_total?: number;
          has_page_discrepancy?: boolean;
          status?: "processing" | "needs_review" | "retake_requested" | "confirmed";
          retake_reason?: string | null;
          model?: string;
          latency_ms?: number | null;
          created_at?: string;
          confirmed_at?: string | null;
        };
        Relationships: [];
      };
      entries: {
        Row: {
          id: string;
          page_id: string | null;
          store_id: string;
          customer_id: string | null;
          extracted_customer_name: string | null;
          item: string;
          quantity: number | null;
          unit_price: number | null;
          amount: number;
          entry_type: "credit" | "payment" | "cash_sale";
          line_discrepancy: boolean;
          confidence: number;
          needs_review: boolean;
          confirmed_by_user: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          page_id?: string | null;
          store_id: string;
          customer_id?: string | null;
          extracted_customer_name?: string | null;
          item: string;
          quantity?: number | null;
          unit_price?: number | null;
          amount: number;
          entry_type?: "credit" | "payment" | "cash_sale";
          line_discrepancy?: boolean;
          confidence?: number;
          needs_review?: boolean;
          confirmed_by_user?: boolean;
          created_at?: string;
        };
        Update: {
          id?: string;
          page_id?: string | null;
          store_id?: string;
          customer_id?: string | null;
          extracted_customer_name?: string | null;
          item?: string;
          quantity?: number | null;
          unit_price?: number | null;
          amount?: number;
          entry_type?: "credit" | "payment" | "cash_sale";
          line_discrepancy?: boolean;
          confidence?: number;
          needs_review?: boolean;
          confirmed_by_user?: boolean;
          created_at?: string;
        };
        Relationships: [];
      };
      reminders: {
        Row: {
          id: string;
          store_id: string;
          customer_id: string;
          tone: "friendly" | "firm";
          message: string;
          model: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          store_id: string;
          customer_id: string;
          tone?: "friendly" | "firm";
          message: string;
          model?: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          store_id?: string;
          customer_id?: string;
          tone?: "friendly" | "firm";
          message?: string;
          model?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      rate_limits: {
        Row: {
          key: string;
          count: number;
          reset_at: string;
        };
        Insert: {
          key: string;
          count?: number;
          reset_at: string;
        };
        Update: {
          key?: string;
          count?: number;
          reset_at?: string;
        };
        Relationships: [];
      };
      audit_logs: {
        Row: {
          id: string;
          occurred_at: string;
          actor_id: string | null;
          store_id: string | null;
          action: string;
          target_type: string | null;
          target_id: string | null;
          status: "success" | "denied" | "error";
          metadata: Json;
        };
        Insert: {
          id?: string;
          occurred_at?: string;
          actor_id?: string | null;
          store_id?: string | null;
          action: string;
          target_type?: string | null;
          target_id?: string | null;
          status: "success" | "denied" | "error";
          metadata?: Json;
        };
        Update: {
          id?: string;
          occurred_at?: string;
          actor_id?: string | null;
          store_id?: string | null;
          action?: string;
          target_type?: string | null;
          target_id?: string | null;
          status?: "success" | "denied" | "error";
          metadata?: Json;
        };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      confirm_page: {
        Args: {
          p_page_id: string;
          p_payload: Record<string, unknown> | Json;
        };
        Returns: Json;
      };
      check_rate_limit: {
        Args: {
          p_key: string;
          p_limit: number;
          p_window_seconds: number;
        };
        Returns: Json;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}
