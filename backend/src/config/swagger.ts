import type { JsonObject } from "swagger-ui-express";

const bearerSecurity = [{ bearerAuth: [] }];

export const swaggerSpec: JsonObject = {
  openapi: "3.0.3",
  info: {
    title: "SafeLink Backend API",
    version: "1.0.0",
    description:
      "Interactive API documentation for the SafeLink backend. Use `POST /api/auth/login` to obtain a JWT token, then click **Authorize** and enter `Bearer <token>` (or just `<token>`) to test protected endpoints.",
  },
  servers: [
    {
      url: "/",
      description: "Current server (matches the host serving /api-docs)",
    },
    {
      url: "https://gbv-hackathon-2026-wqi0.onrender.com",
      description: "Deployed Render backend",
    },
    {
      url: "http://localhost:5000",
      description: "Local development server",
    },
  ],
  tags: [
    { name: "System", description: "Health & status checks" },
    { name: "Auth", description: "Unified login, registration, profile & password recovery" },
    { name: "Sessions", description: "Legacy/cookie survivor session endpoints" },
    { name: "Reports", description: "Screening, drafts, survivor reports & emergency assistance" },
    { name: "Reviewer", description: "Reviewer queue, claim, status & messaging" },
    { name: "Advisors", description: "Advisor authentication, portal & admin advisor management" },
    { name: "Conversations", description: "Survivor-advisor messaging & chat reports" },
    { name: "Saved Info", description: "Survivor saved info & advisor sharing" },
    { name: "RAG Support", description: "AI support guidance & admin knowledge documents" },
    { name: "Admin", description: "Admin dashboard, reviewers, awareness & emergency management" },
    { name: "Kora & Public", description: "Kora videos, facilities, services, civic & justice entries" },
  ],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: "http",
        scheme: "bearer",
        bearerFormat: "JWT",
        description: "Paste the JWT returned by /api/auth/login",
      },
    },
    schemas: {
      ErrorResponse: {
        type: "object",
        properties: {
          message: { type: "string", example: "Authentication required." },
        },
      },
      LoginRequest: {
        type: "object",
        required: ["id", "password"],
        properties: {
          id: {
            type: "string",
            example: "ADMIN-001",
            description: "Account ID (ADMIN-*, ADV-*, REV-*, or SF-*)",
          },
          password: {
            type: "string",
            format: "password",
            example: "your-password",
          },
        },
      },
      LoginResponse: {
        type: "object",
        properties: {
          message: { type: "string", example: "Login successful." },
          token: { type: "string" },
          role: {
            type: "string",
            enum: ["survivor", "advisor", "admin", "reviewer"],
          },
          id: { type: "string" },
          mustChangePassword: { type: "boolean" },
        },
      },
      RegisterAnonymousRequest: {
        type: "object",
        required: ["password"],
        properties: {
          password: { type: "string", minLength: 8, maxLength: 72 },
          language: {
            type: "string",
            enum: ["en", "am", "om", "ti"],
            default: "en",
          },
        },
      },
      RegisterConfidentialRequest: {
        type: "object",
        required: ["password"],
        properties: {
          password: { type: "string", minLength: 8, maxLength: 72 },
          preferred_language: {
            type: "string",
            enum: ["en", "am", "om", "ti"],
            default: "en",
          },
          name: { type: "string" },
          age: { type: "integer", minimum: 1, maximum: 120 },
          gender: {
            type: "string",
            enum: ["female", "male", "non_binary", "other", "prefer_not_to_say"],
          },
          phone: { type: "string" },
          email: { type: "string", format: "email" },
        },
      },
      ScreeningEvaluateRequest: {
        type: "object",
        required: [
          "q1_category",
          "q2_unwanted_or_harmful",
          "q3_force_or_power_abuse",
          "q4_gender_connected",
          "q5_safety_dignity_impact",
        ],
        properties: {
          q1_category: {
            type: "string",
            enum: [
              "physical_violence",
              "sexual_violence",
              "emotional_abuse",
              "economic_abuse",
              "gender_discrimination",
              "something_else",
            ],
          },
          q2_unwanted_or_harmful: { type: "string", enum: ["yes", "no", "not_sure"] },
          q3_force_or_power_abuse: { type: "string", enum: ["yes", "no", "not_sure"] },
          q4_gender_connected: { type: "string", enum: ["yes", "no", "not_sure"] },
          q5_safety_dignity_impact: { type: "string", enum: ["yes", "no", "not_sure"] },
          q6_brief_description: { type: "string" },
        },
      },
      RagChatRequest: {
        type: "object",
        required: ["message"],
        properties: {
          message: { type: "string", example: "What medical support services are available?" },
          ragConversationId: { type: "string" },
          language: { type: "string", enum: ["en", "am", "om", "ti"] },
        },
      },
    },
  },
  paths: {
    "/health": {
      get: {
        tags: ["System"],
        summary: "Health check",
        responses: {
          "200": {
            description: "Backend is healthy",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    success: { type: "boolean", example: true },
                    message: { type: "string", example: "SafeLink backend is running" },
                  },
                },
              },
            },
          },
        },
      },
    },

    // ==================== AUTH ====================
    "/api/auth/login": {
      post: {
        tags: ["Auth"],
        summary: "Unified login for Admin, Advisor, Reviewer, or Survivor",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/LoginRequest" },
            },
          },
        },
        responses: {
          "200": {
            description: "Authenticated successfully",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/LoginResponse" },
              },
            },
          },
          "401": { description: "Invalid ID or password" },
          "429": { description: "Too many failed attempts" },
        },
      },
    },
    "/api/auth/register/anonymous": {
      post: {
        tags: ["Auth"],
        summary: "Register an anonymous survivor account",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/RegisterAnonymousRequest" },
            },
          },
        },
        responses: {
          "201": { description: "Anonymous account created with recovery code" },
          "400": { description: "Validation error" },
        },
      },
    },
    "/api/auth/register/confidential": {
      post: {
        tags: ["Auth"],
        summary: "Register a confidential survivor account",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/RegisterConfidentialRequest" },
            },
          },
        },
        responses: {
          "201": { description: "Confidential account created" },
          "400": { description: "Validation error" },
          "409": { description: "Email or phone already in use" },
        },
      },
    },
    "/api/auth/me": {
      get: {
        tags: ["Auth"],
        summary: "Get current authenticated account",
        security: bearerSecurity,
        responses: {
          "200": { description: "Current account details" },
          "401": { description: "Unauthorized" },
        },
      },
    },
    "/api/auth/logout": {
      post: {
        tags: ["Auth"],
        summary: "Log out current account and revoke token",
        security: bearerSecurity,
        responses: {
          "200": { description: "Logged out" },
        },
      },
    },
    "/api/auth/change-password": {
      post: {
        tags: ["Auth"],
        summary: "Change password for authenticated account",
        security: bearerSecurity,
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["newPassword", "confirmPassword"],
                properties: {
                  currentPassword: { type: "string" },
                  newPassword: { type: "string", minLength: 8, maxLength: 72 },
                  confirmPassword: { type: "string", minLength: 8, maxLength: 72 },
                },
              },
            },
          },
        },
        responses: {
          "200": { description: "Password changed" },
          "400": { description: "Validation error" },
          "401": { description: "Unauthorized" },
        },
      },
    },
    "/api/auth/confidential/profile": {
      get: {
        tags: ["Auth"],
        summary: "Get confidential survivor profile (survivor only)",
        security: bearerSecurity,
        responses: {
          "200": { description: "Decrypted confidential profile" },
          "401": { description: "Unauthorized" },
        },
      },
      patch: {
        tags: ["Auth"],
        summary: "Update confidential survivor profile (survivor only)",
        security: bearerSecurity,
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  name: { type: "string" },
                  age: { type: "integer", nullable: true },
                  gender: { type: "string" },
                  phone: { type: "string", nullable: true },
                  email: { type: "string", nullable: true },
                  preferred_language: { type: "string", enum: ["en", "am", "om", "ti"] },
                },
              },
            },
          },
        },
        responses: {
          "200": { description: "Profile updated" },
          "401": { description: "Unauthorized" },
        },
      },
    },

    // ==================== SESSIONS ====================
    "/session/csrf": {
      get: {
        tags: ["Sessions"],
        summary: "Issue CSRF token for cookie session",
        responses: { "200": { description: "CSRF token returned" } },
      },
    },
    "/session/{id}": {
      get: {
        tags: ["Sessions"],
        summary: "Get session details by SafeLink ID",
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string" } },
        ],
        responses: {
          "200": { description: "Session found" },
          "401": { description: "Unauthorized" },
        },
      },
    },

    // ==================== REPORTS & EMERGENCY ====================
    "/api/reports/emergency-contacts": {
      get: {
        tags: ["Reports"],
        summary: "List active public emergency contacts",
        responses: { "200": { description: "Emergency contacts list" } },
      },
    },
    "/api/reports/emergency-assistance": {
      post: {
        tags: ["Reports"],
        summary: "Submit a public urgent emergency assistance request",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  message: { type: "string" },
                  location_note: { type: "string" },
                },
              },
            },
          },
        },
        responses: { "201": { description: "Emergency request submitted" } },
      },
    },
    "/api/reports/screening/evaluate": {
      post: {
        tags: ["Reports"],
        summary: "Evaluate survivor screening responses",
        security: bearerSecurity,
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/ScreeningEvaluateRequest" },
            },
          },
        },
        responses: { "200": { description: "Screening evaluated" } },
      },
    },
    "/api/reports/drafts": {
      get: {
        tags: ["Reports"],
        summary: "List current survivor's report drafts",
        security: bearerSecurity,
        responses: { "200": { description: "Drafts list" } },
      },
    },
    "/api/reports/submit": {
      post: {
        tags: ["Reports"],
        summary: "Submit a survivor GBV report",
        security: bearerSecurity,
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  method: { type: "string", enum: ["form", "chat", "letter"] },
                  urgent: { type: "boolean" },
                  reporter_role: { type: "string" },
                  payload: { type: "object" },
                },
              },
            },
          },
        },
        responses: { "201": { description: "Report submitted" } },
      },
    },
    "/api/reports/my": {
      get: {
        tags: ["Reports"],
        summary: "List survivor's submitted reports",
        security: bearerSecurity,
        responses: { "200": { description: "Reports list" } },
      },
    },
    "/api/reports/my/{reportId}": {
      get: {
        tags: ["Reports"],
        summary: "Get detail for a survivor's report",
        security: bearerSecurity,
        parameters: [
          { name: "reportId", in: "path", required: true, schema: { type: "string" } },
        ],
        responses: { "200": { description: "Report detail" } },
      },
    },
    "/api/reports/notifications": {
      get: {
        tags: ["Reports"],
        summary: "Get survivor report notifications",
        security: bearerSecurity,
        responses: { "200": { description: "Notifications list" } },
      },
    },

    // ==================== REVIEWER ====================
    "/api/reviewer/dashboard": {
      get: {
        tags: ["Reviewer"],
        summary: "Get reviewer dashboard summary",
        security: bearerSecurity,
        responses: { "200": { description: "Reviewer profile & stats" } },
      },
    },
    "/api/reviewer/reports/queue": {
      get: {
        tags: ["Reviewer"],
        summary: "Get unclaimed reports queue",
        security: bearerSecurity,
        responses: { "200": { description: "Unclaimed reports queue" } },
      },
    },
    "/api/reviewer/reports/assigned": {
      get: {
        tags: ["Reviewer"],
        summary: "Get reports assigned to current reviewer",
        security: bearerSecurity,
        responses: { "200": { description: "Assigned reports" } },
      },
    },
    "/api/reviewer/reports/{reportId}/claim": {
      post: {
        tags: ["Reviewer"],
        summary: "Claim an unclaimed report",
        security: bearerSecurity,
        parameters: [
          { name: "reportId", in: "path", required: true, schema: { type: "string" } },
        ],
        responses: {
          "200": { description: "Report claimed" },
          "409": { description: "Already claimed" },
        },
      },
    },
    "/api/reviewer/reports/{reportId}": {
      get: {
        tags: ["Reviewer"],
        summary: "Get assigned report details",
        security: bearerSecurity,
        parameters: [
          { name: "reportId", in: "path", required: true, schema: { type: "string" } },
        ],
        responses: { "200": { description: "Report detail" } },
      },
    },
    "/api/reviewer/reports/{reportId}/status": {
      patch: {
        tags: ["Reviewer"],
        summary: "Update assigned report status",
        security: bearerSecurity,
        parameters: [
          { name: "reportId", in: "path", required: true, schema: { type: "string" } },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["status"],
                properties: {
                  status: {
                    type: "string",
                    enum: ["received", "under_review", "info_requested", "referred", "closed"],
                  },
                  note: { type: "string" },
                },
              },
            },
          },
        },
        responses: { "200": { description: "Status updated" } },
      },
    },

    // ==================== ADVISORS ====================
    "/api/advisors/available": {
      get: {
        tags: ["Advisors"],
        summary: "List currently available advisors by specialty",
        responses: { "200": { description: "Available advisors" } },
      },
    },
    "/api/advisor-portal/profile": {
      get: {
        tags: ["Advisors"],
        summary: "Get logged-in advisor profile",
        security: bearerSecurity,
        responses: { "200": { description: "Advisor profile" } },
      },
      patch: {
        tags: ["Advisors"],
        summary: "Update logged-in advisor profile",
        security: bearerSecurity,
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  name: { type: "string" },
                  phone_number: { type: "string" },
                  location: { type: "string" },
                  working_hours: {
                    type: "object",
                    properties: {
                      start: { type: "string", example: "09:00" },
                      end: { type: "string", example: "17:00" },
                    },
                  },
                },
              },
            },
          },
        },
        responses: { "200": { description: "Advisor profile updated" } },
      },
    },
    "/api/advisor-portal/conversations": {
      get: {
        tags: ["Advisors"],
        summary: "List logged-in advisor conversations",
        security: bearerSecurity,
        responses: { "200": { description: "Conversations list" } },
      },
    },
    "/api/advisors": {
      get: {
        tags: ["Advisors"],
        summary: "List all advisors (admin only)",
        security: bearerSecurity,
        responses: { "200": { description: "Advisors list" } },
      },
      post: {
        tags: ["Advisors"],
        summary: "Create a new advisor account (admin only)",
        security: bearerSecurity,
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["name", "email", "type"],
                properties: {
                  name: { type: "string" },
                  email: { type: "string", format: "email" },
                  type: { type: "string", enum: ["medical", "legal", "psychological"] },
                  gender: { type: "string", enum: ["male", "female"] },
                  location: { type: "string" },
                },
              },
            },
          },
        },
        responses: { "201": { description: "Advisor created" } },
      },
    },

    // ==================== CONVERSATIONS & SAVED INFO ====================
    "/api/conversations/pending": {
      get: {
        tags: ["Conversations"],
        summary: "List pending conversations for logged-in advisor",
        security: bearerSecurity,
        responses: { "200": { description: "Pending conversations" } },
      },
    },
    "/api/conversations/{id}": {
      get: {
        tags: ["Conversations"],
        summary: "Get a conversation by ID",
        security: bearerSecurity,
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string" } },
        ],
        responses: { "200": { description: "Conversation details" } },
      },
    },
    "/api/conversations/{id}/message": {
      post: {
        tags: ["Conversations"],
        summary: "Send a message in a conversation",
        security: bearerSecurity,
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string" } },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["text"],
                properties: { text: { type: "string" } },
              },
            },
          },
        },
        responses: { "200": { description: "Message sent" } },
      },
    },
    "/api/saved-info": {
      get: {
        tags: ["Saved Info"],
        summary: "List survivor's saved information items",
        security: bearerSecurity,
        responses: { "200": { description: "Saved items" } },
      },
      post: {
        tags: ["Saved Info"],
        summary: "Create a saved information item",
        security: bearerSecurity,
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["saved_content"],
                properties: { saved_content: { type: "string" } },
              },
            },
          },
        },
        responses: { "201": { description: "Saved item created" } },
      },
    },
    "/api/chat-reports": {
      post: {
        tags: ["Conversations"],
        summary: "Submit a chat misconduct report",
        security: bearerSecurity,
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["conversation_id", "category", "description"],
                properties: {
                  conversation_id: { type: "string" },
                  category: { type: "string" },
                  description: { type: "string" },
                },
              },
            },
          },
        },
        responses: { "201": { description: "Chat report submitted" } },
      },
    },

    // ==================== RAG SUPPORT ====================
    "/api/rag/capabilities": {
      get: {
        tags: ["RAG Support"],
        summary: "Get RAG support capabilities & supported languages",
        responses: { "200": { description: "Capabilities object" } },
      },
    },
    "/api/rag/conversations": {
      get: {
        tags: ["RAG Support"],
        summary: "List survivor RAG support conversations",
        security: bearerSecurity,
        responses: { "200": { description: "RAG conversations" } },
      },
      post: {
        tags: ["RAG Support"],
        summary: "Create a new RAG support conversation",
        security: bearerSecurity,
        responses: { "201": { description: "RAG conversation created" } },
      },
    },
    "/api/rag/chat": {
      post: {
        tags: ["RAG Support"],
        summary: "Send a message to AI RAG support",
        security: bearerSecurity,
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/RagChatRequest" },
            },
          },
        },
        responses: { "200": { description: "AI guidance response" } },
      },
    },
    "/api/admin/rag/documents": {
      get: {
        tags: ["RAG Support"],
        summary: "List knowledge base documents (admin only)",
        security: bearerSecurity,
        responses: { "200": { description: "Documents list" } },
      },
    },

    // ==================== ADMIN ====================
    "/api/admin/dashboard": {
      get: {
        tags: ["Admin"],
        summary: "Get admin dashboard statistics",
        security: bearerSecurity,
        responses: { "200": { description: "Dashboard statistics" } },
      },
    },
    "/api/admin/test": {
      get: {
        tags: ["Admin"],
        summary: "Verify admin authentication",
        security: bearerSecurity,
        responses: { "200": { description: "Admin auth valid" } },
      },
    },
    "/api/admin/reviewers": {
      get: {
        tags: ["Admin"],
        summary: "List all reviewers (admin only)",
        security: bearerSecurity,
        responses: { "200": { description: "Reviewers list" } },
      },
      post: {
        tags: ["Admin"],
        summary: "Create a reviewer account (admin only)",
        security: bearerSecurity,
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["name", "email"],
                properties: {
                  name: { type: "string" },
                  email: { type: "string", format: "email" },
                  gender: { type: "string", enum: ["male", "female"] },
                  location: { type: "string" },
                },
              },
            },
          },
        },
        responses: { "201": { description: "Reviewer created" } },
      },
    },
    "/api/admin/emergency-contacts": {
      get: {
        tags: ["Admin"],
        summary: "List emergency contacts (admin only)",
        security: bearerSecurity,
        responses: { "200": { description: "Emergency contacts" } },
      },
    },
    "/api/admin/emergency-requests": {
      get: {
        tags: ["Admin"],
        summary: "List emergency assistance requests (admin only)",
        security: bearerSecurity,
        responses: { "200": { description: "Emergency requests" } },
      },
    },
    "/api/admin/awareness-posts": {
      get: {
        tags: ["Admin"],
        summary: "List awareness posts",
        responses: { "200": { description: "Awareness posts" } },
      },
      post: {
        tags: ["Admin"],
        summary: "Create an awareness post (admin only)",
        security: bearerSecurity,
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["language", "title", "content"],
                properties: {
                  language: { type: "string", enum: ["en", "am", "om", "ti"] },
                  title: { type: "string" },
                  content: { type: "string" },
                },
              },
            },
          },
        },
        responses: { "201": { description: "Awareness post created" } },
      },
    },

    // ==================== KORA & PUBLIC ====================
    "/api/kora/videos/published": {
      get: {
        tags: ["Kora & Public"],
        summary: "List published Kora videos",
        responses: { "200": { description: "Published videos" } },
      },
    },
    "/api/kora/videos": {
      get: {
        tags: ["Kora & Public"],
        summary: "List all Kora videos (admin only)",
        security: bearerSecurity,
        responses: { "200": { description: "All videos" } },
      },
    },
    "/api/facilities": {
      get: {
        tags: ["Kora & Public"],
        summary: "List support facilities",
        parameters: [
          { name: "search", in: "query", schema: { type: "string" } },
          { name: "location", in: "query", schema: { type: "string" } },
        ],
        responses: { "200": { description: "Facilities list" } },
      },
    },
    "/api/services": {
      get: {
        tags: ["Kora & Public"],
        summary: "List available support service categories",
        responses: { "200": { description: "Services list" } },
      },
    },
    "/api/civic/reports": {
      post: {
        tags: ["Kora & Public"],
        summary: "Submit an anonymous civic misconduct report",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["category", "title", "description"],
                properties: {
                  category: { type: "string" },
                  title: { type: "string" },
                  description: { type: "string" },
                },
              },
            },
          },
        },
        responses: { "201": { description: "Civic report submitted" } },
      },
    },
    "/api/justice/entries": {
      get: {
        tags: ["Kora & Public"],
        summary: "List published justice & accountability entries",
        responses: { "200": { description: "Published justice entries" } },
      },
    },
    "/api/translate": {
      post: {
        tags: ["Kora & Public"],
        summary: "Translate public content",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["targetLang"],
                properties: {
                  text: { type: "string" },
                  targetLang: { type: "string", enum: ["en", "am", "om", "ti"] },
                },
              },
            },
          },
        },
        responses: { "200": { description: "Translated text" } },
      },
    },
  },
};
