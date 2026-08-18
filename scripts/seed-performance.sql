TRUNCATE TABLE logs RESTART IDENTITY;

INSERT INTO logs (
  timestamp,
  level,
  service,
  message,
  attributes
)
SELECT
  NOW() - (random() * INTERVAL '7 days'),
  (ARRAY['debug', 'info', 'warn', 'error'])
    [1 + FLOOR(random() * 4)::int],
  (ARRAY['auth', 'payments', 'checkout', 'api', 'worker'])
    [1 + FLOOR(random() * 5)::int],
  'Synthetic log message ' || gs,
  jsonb_build_object(
    'region',
    (ARRAY['eu', 'us', 'apac'])
      [1 + FLOOR(random() * 3)::int],
    'user_id',
    1 + FLOOR(random() * 100000)::int,
    'retry',
    random() < 0.1
  )
FROM generate_series(1, 1000000) AS gs;

ANALYZE logs;