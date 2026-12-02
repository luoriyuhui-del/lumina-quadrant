package com.luminaquadrant.ai.prompt;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;

@Component
public class PromptRegistry {

  private final Map<String, String> cache = new ConcurrentHashMap<>();

  public String render(String templateName, Map<String, String> variables) {
    String template = cache.computeIfAbsent(templateName, this::loadTemplate);
    String rendered = template;
    for (Map.Entry<String, String> entry : variables.entrySet()) {
      rendered = rendered.replace("{{" + entry.getKey() + "}}", entry.getValue());
    }
    return rendered;
  }

  private String loadTemplate(String name) {
    ClassPathResource resource = new ClassPathResource("prompts/" + name + ".md");
    try {
      return resource.getContentAsString(StandardCharsets.UTF_8);
    } catch (IOException error) {
      throw new IllegalStateException("Failed to load prompt template: " + name, error);
    }
  }
}
