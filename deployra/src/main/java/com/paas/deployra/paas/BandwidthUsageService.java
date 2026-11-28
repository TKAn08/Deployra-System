/*
 * Click nbfs://nbhost/SystemFileSystem/Templates/Licenses/license-default.txt to change this license
 * Click nbfs://nbhost/SystemFileSystem/Templates/Classes/Class.java to edit this template
 */
package com.paas.deployra.paas;

import java.time.Clock;
import java.time.LocalDate;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 *
 * @author ADMIN
 */
@Service
@RequiredArgsConstructor
public class BandwidthUsageService {

    private final AppServiceRepository appServiceRepository;
    private final BandwidthUsageDailyRepository bandwidthRepository;
    private final Clock clock;

    @Transactional
    public void recordBytesOut(Long serviceId, long deltaBytes) {
        if (deltaBytes <= 0) {
            return;
        }

        AppService service = appServiceRepository.findLockedById(serviceId)
                .orElseThrow(() -> new IllegalArgumentException(
                "KhÃ´ng tÃ¬m tháº¥y service " + serviceId));

        LocalDate usageDate = LocalDate.now(clock);

        BandwidthUsageDaily usage = bandwidthRepository
                .findByServiceIdAndUsageDate(serviceId, usageDate)
                .orElseGet(() -> {
                    BandwidthUsageDaily newUsage = new BandwidthUsageDaily();
                    newUsage.setService(service);
                    newUsage.setUsageDate(usageDate);
                    return newUsage;
                });

        usage.setBytesOut(Math.addExact(usage.getBytesOut(), deltaBytes));
        bandwidthRepository.save(usage);
    }
}