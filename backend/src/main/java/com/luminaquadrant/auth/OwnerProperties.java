package com.luminaquadrant.auth;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "app.owner")
public record OwnerProperties(String username, String password) {}
