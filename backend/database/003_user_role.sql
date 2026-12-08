/* Roles: ADMIN sees and manages the logins (Settings → Users); USER only changes their own password.
   The first login becomes Morvin's admin login "ms". Usernames are stored lower-case and matched case-insensitively. */
ALTER TABLE APP_USER ADD ROLE NVARCHAR(10) NOT NULL CONSTRAINT DF_APP_USER_ROLE DEFAULT 'USER';
GO
UPDATE APP_USER SET USERNAME = 'ms', FULL_NAME = 'Morvin Vekariya', ROLE = 'ADMIN' WHERE USERNAME = 'admin';
UPDATE APP_USER SET USERNAME = LOWER(USERNAME);
