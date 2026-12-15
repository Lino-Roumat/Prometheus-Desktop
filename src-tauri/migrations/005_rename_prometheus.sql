UPDATE settings SET value = replace(value, 'You are CamelAi', 'You are Prometheus') WHERE key = 'systemPrompt';
