package com.luminaquadrant.ai.client;

import java.util.function.Consumer;

public interface LlmProvider {

  boolean isLive();

  String providerName();

  String modelName();

  LlmResult completeJson(String systemPrompt, String userPrompt);

  LlmResult streamText(String systemPrompt, String userPrompt, Consumer<String> onDelta);
}
