package com.luminaquadrant.auth;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
public class DemoAccountCleanupJob {

  private static final Logger log = LoggerFactory.getLogger(DemoAccountCleanupJob.class);

  private final UserMapper userMapper;
  private final DemoDataSeeder demoDataSeeder;
  private final Clock clock;

  public DemoAccountCleanupJob(UserMapper userMapper, DemoDataSeeder demoDataSeeder, Clock clock) {
    this.userMapper = userMapper;
    this.demoDataSeeder = demoDataSeeder;
    this.clock = clock;
  }

  @Scheduled(fixedDelayString = "${app.demo.cleanup-interval-ms:3600000}")
  public int cleanupExpiredDemoAccounts() {
    Instant now = clock.instant();
    List<UserEntity> expired =
        userMapper.selectList(
            Wrappers.<UserEntity>lambdaQuery()
                .eq(UserEntity::getDemo, true)
                .isNotNull(UserEntity::getDemoExpiresAt)
                .lt(UserEntity::getDemoExpiresAt, now));
    if (expired == null || expired.isEmpty()) {
      return 0;
    }
    int removed = 0;
    for (UserEntity user : expired) {
      demoDataSeeder.clearUserData(user.getId());
      userMapper.deleteById(user.getId());
      removed++;
    }
    log.info("Cleaned up {} expired demo account(s)", removed);
    return removed;
  }
}
