package com.luminaquadrant.auth;

import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

@Component
public class OwnerAccountInitializer implements ApplicationRunner {

  private final UserMapper userMapper;
  private final OwnerProperties ownerProperties;
  private final PasswordEncoder passwordEncoder;

  public OwnerAccountInitializer(
      UserMapper userMapper, OwnerProperties ownerProperties, PasswordEncoder passwordEncoder) {
    this.userMapper = userMapper;
    this.ownerProperties = ownerProperties;
    this.passwordEncoder = passwordEncoder;
  }

  @Override
  public void run(ApplicationArguments args) {
    if (userMapper.selectCount(null) > 0) {
      return;
    }
    if (!StringUtils.hasText(ownerProperties.username())
        || !StringUtils.hasText(ownerProperties.password())) {
      throw new IllegalStateException(
          "OWNER_USERNAME and OWNER_PASSWORD are required to initialize the owner account");
    }

    UserEntity user = new UserEntity();
    String username = ownerProperties.username().trim();
    user.setUsername(username);
    user.setDisplayName(username);
    user.setPasswordHash(passwordEncoder.encode(ownerProperties.password()));
    user.setDemo(false);
    userMapper.insert(user);
  }
}
