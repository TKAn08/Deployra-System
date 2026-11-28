package com.paas.deployra.job;

import com.paas.deployra.entitlement.EntitlementCodes;
import com.paas.deployra.entitlement.EntitlementService;
import com.paas.deployra.entitlement.Limit;
import com.paas.deployra.paas.AppService;
import com.paas.deployra.paas.AppServiceRepository;
import com.paas.deployra.runtime.ContainerRuntime;
import java.time.Clock;
import java.time.Instant;
import java.time.YearMonth;
import java.time.ZoneOffset;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

@Slf4j
@Component
@RequiredArgsConstructor
@ConditionalOnProperty(name = "deployra.bandwidth.metrics-url")
public class BandwidthQuotaJob {

    private final AppServiceRepository appServiceRepository;
    private final EntitlementService entitlementService;
    private final ContainerRuntime containerRuntime;
    private final Clock clock;

    @Scheduled(fixedDelay = 60_000)
    @Transactional
    public void suspendAppsOverQuota() {
        List<AppService> services = appServiceRepository
                .findByTypeAndStatusInAndDeletedAtIsNullAndProjectDeletedAtIsNull(
                        AppService.Type.APP,
                        List.of(AppService.Status.RUNNING, AppService.Status.SLEEPING));

        Map<Long, Boolean> exceededByUser = new HashMap<>();

        for (AppService service : services) {
            Long userId = service.getProject().getOwner().getId();

            boolean exceeded = exceededByUser.computeIfAbsent(
                    userId, entitlementService::isBandwidthExceeded);

            if (!exceeded) {
                continue;
            }

            try {
                containerRuntime.stop(service);
            } catch (IllegalStateException e) {
                log.warn("Không dừng được service {} khi hết quota bandwidth",
                        service.getId(), e);
                continue;
            }

            service.setStatus(AppService.Status.SUSPENDED);
            service.setSuspendedReason(AppService.SuspendedReason.BANDWIDTH_EXCEEDED);
            service.setSuspendedAt(clock.instant());
        }
    }

    @Scheduled(fixedDelay = 60_000)
    @Transactional
    public void liftBandwidthSuspensions() {
        Instant monthStart = YearMonth.now(clock)
                .atDay(1)
                .atStartOfDay(ZoneOffset.UTC)
                .toInstant();

        List<AppService> suspendedApps = appServiceRepository
                .findByTypeAndStatusAndSuspendedReasonAndSuspendedAtBeforeAndDeletedAtIsNullAndProjectDeletedAtIsNullOrderByIdAsc(
                        AppService.Type.APP,
                        AppService.Status.SUSPENDED,
                        AppService.SuspendedReason.BANDWIDTH_EXCEEDED,
                        monthStart);

        for (AppService service : suspendedApps) {
            Long ownerId = service.getProject().getOwner().getId();
            if (entitlementService.isBandwidthExceeded(ownerId)) {
                continue;
            }

            service.setStatus(AppService.Status.STOPPED);
            service.setSuspendedReason(null);
            service.setSuspendedAt(null);
        }
    }
}
