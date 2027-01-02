-- Bổ sung cột role cho bảng users và bảng revoked_tokens cho JWT logout
ALTER TABLE users
    ADD COLUMN IF NOT EXISTS role varchar(20) NOT NULL DEFAULT 'ROLE_USER';

CREATE TABLE IF NOT EXISTS revoked_tokens (
    jti        varchar(36)                 NOT NULL,
    expires_at timestamp(6) with time zone NOT NULL,
    CONSTRAINT pk_revoked_tokens PRIMARY KEY (jti)
);
