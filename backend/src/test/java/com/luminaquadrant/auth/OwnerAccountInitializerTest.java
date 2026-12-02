package com.luminaquadrant.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;

@ExtendWith(MockitoExtension.class)
class OwnerAccountInitializerTest {

  @Mock private UserMapper userMapper;
  private final PasswordEncoder passwordEncoder = new BCryptPasswordEncoder();

  @Test
  void createsEncodedOwnerWhenDatabaseIsEmpty() {
    when(userMapper.selectCount(null)).thenReturn(0L);
    OwnerAccountInitializer initializer =
        new OwnerAccountInitializer(
            userMapper, new OwnerProperties("owner", "secret"), passwordEncoder);

    initializer.run(null);

    ArgumentCaptor<UserEntity> captor = ArgumentCaptor.forClass(UserEntity.class);
    verify(userMapper).insert(captor.capture());
    assertThat(captor.getValue().getUsername()).isEqualTo("owner");
    assertThat(captor.getValue().getPasswordHash()).isNotEqualTo("secret");
    assertThat(passwordEncoder.matches("secret", captor.getValue().getPasswordHash())).isTrue();
  }

  @Test
  void doesNotOverwriteExistingOwner() {
    when(userMapper.selectCount(null)).thenReturn(1L);
    OwnerAccountInitializer initializer =
        new OwnerAccountInitializer(userMapper, new OwnerProperties(null, null), passwordEncoder);

    initializer.run(null);

    verify(userMapper, never()).insert(any(UserEntity.class));
  }

  @Test
  void failsClearlyWhenInitialCredentialsAreMissing() {
    when(userMapper.selectCount(null)).thenReturn(0L);
    OwnerAccountInitializer initializer =
        new OwnerAccountInitializer(userMapper, new OwnerProperties("", ""), passwordEncoder);

    assertThatThrownBy(() -> initializer.run(null))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("OWNER_USERNAME");
    verify(userMapper, never()).insert(any(UserEntity.class));
  }
}
